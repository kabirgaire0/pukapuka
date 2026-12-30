// Broken links in the built site. `node scripts/check-links.ts dist` reads files only: every link inside the site must
// lead to a file, and a # to a part of that page. With `outside` (weekly.yml) it asks each other site's address once instead: 404
// and 410 are broken; a site that refuses programs is "not checked", said so, and left alone.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { USER_AGENT } from "../pipeline/http.ts";
import { SITE_ADDRESS } from "../src/lib/site.ts";
import { report } from "./report.ts";

const pagesIn = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { recursive: true, encoding: "utf8" }) : []).filter((path) => path.endsWith(".html")).sort();
const plain = (text: string): string => text.replaceAll("&amp;", "&").replaceAll("&#38;", "&");
/** Every href and src of a page, and the full addresses in its meta tags. */
const linksOf = (html: string): string[] => [
  ...html.matchAll(/<[a-z][^<>]*?\s(?:href|src)=(?:"([^"]*)"|'([^']*)')/gi), ...html.matchAll(/<meta\s[^<>]*?content=(?:"(https:\/\/[^"\s]*)"|'(https:\/\/[^'\s]*)')/gi),
].map(([, double, single]) => plain(double ?? single ?? ""));
const HERE = "https://site.invalid"; // stands for the site while it has no address

/** Each link of the built site as a full address, by page. */
function linksIn(dir: string, address: string): { page: string; link: string; to: URL }[] {
  return pagesIn(dir).flatMap((page) => {
    const from = new URL(page.replace(/index\.html$/, ""), `${HERE}/`);
    return linksOf(readFileSync(join(dir, page), "utf8")).flatMap((link) => {
      const to = URL.parse(address !== "" && link.startsWith(address) ? link.slice(address.length) || "/" : link, from);
      return to === null ? [{ page, link, to: new URL("/no-such-address", HERE) }] : to.protocol === "https:" ? [{ page, link, to }] : [];
    });
  });
}

export function brokenInside(dir: string, address: string): string[] {
  if (pagesIn(dir).length === 0) return [`${dir}: holds no page`];
  return linksIn(dir, address).filter(({ to }) => to.origin === HERE).flatMap(({ page, link, to }) => {
    const path = decodeURIComponent(to.pathname), file = join(dir, path.endsWith("/") ? `${path}index.html` : path), part = decodeURIComponent(to.hash.slice(1));
    if (link === "" || !existsSync(file) || !statSync(file).isFile()) return [`${page}: ${JSON.stringify(link)} leads to nothing`];
    if (part === "" || part.includes("=")) return []; // "#pay=…" is an entry of the form, no part of a page
    return readFileSync(file, "utf8").includes(` id="${part}"`) ? [] : [`${page}: ${JSON.stringify(link)}: that page has no part of this name`];
  });
}

export const outsideLinks = (dir: string, address: string): string[] =>
  [...new Set(linksIn(dir, address).filter(({ to }) => to.origin !== HERE).map(({ to }) => { to.hash = ""; return to.href; }))].sort();

const PAUSE_MS = 1100, MOST_REQUESTS = 5;
export async function tryOutside(links: string[], fetchImpl: typeof fetch = fetch, wait: (ms: number) => Promise<unknown> = (ms) => new Promise((done) => setTimeout(done, ms))): Promise<{ broken: string[]; not: string[]; fine: number }> {
  const broken: string[] = [], not: string[] = [], asked = new Map<string, number>(), closed = new Map<string, string>();
  let fine = 0;
  for (const link of links) {
    const { host } = new URL(link), times = asked.get(host) ?? 0, why = closed.get(host) ?? (times >= MOST_REQUESTS ? `${host} was asked ${times} times already` : undefined);
    if (why !== undefined) { not.push(`${link}: ${why}`); continue; }
    if (asked.size > 0) await wait(PAUSE_MS);
    asked.set(host, times + 1);
    let said: string;
    try {
      const response = await fetchImpl(link, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(30_000) });
      await response.body?.cancel();
      if (response.ok) { fine += 1; continue; }
      said = `HTTP ${response.status}`;
      if (response.status === 404 || response.status === 410) { broken.push(`${link}: ${said}`); continue; }
    } catch (error) { said = error instanceof Error ? error.message : String(error); }
    closed.set(host, `${host} did not let us look (${said})`); not.push(`${link}: ${closed.get(host)}`);
  }
  return { broken, not, fine };
}

if (import.meta.main) {
  const dir = process.argv[2] ?? "dist";
  if (process.argv[3] !== "outside") report("check-links", brokenInside(dir, SITE_ADDRESS), pagesIn(dir).length, "pages");
  else {
    const links = outsideLinks(dir, SITE_ADDRESS), { broken, not, fine } = await tryOutside(links);
    for (const line of not) console.log(`check-links: NOT CHECKED: ${line}`);
    report("check-links", links.length === 0 ? [`${dir}: holds no link to another site`] : broken, fine, `of ${links.length} outside links`);
  }
}
