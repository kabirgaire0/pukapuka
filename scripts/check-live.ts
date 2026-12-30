// After a deploy: does a visitor get what was built? `node scripts/check-live.ts <folder> [second address]` asks the
// site's own address (SITE_ADDRESS) for every file of the build, and checks the answer, the headers, and that search
// engines are let in there. The host's second address, if it is named, must keep them out.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { USER_AGENT } from "../pipeline/http.ts";
import { SITE_ADDRESS } from "../src/lib/site.ts";
import { report } from "./report.ts";

const filesIn = (dir: string): string[] =>
  (existsSync(dir) ? readdirSync(dir, { recursive: true, encoding: "utf8" }) : []).filter((path) => path !== "_headers" && statSync(join(dir, path)).isFile()).sort();

/** The headers that _headers gives to every path: the lines under "/*". */
function headersForAll(text: string): [name: string, value: string][] {
  const lines = text.split("\n"), from = lines.indexOf("/*") + 1, rest = lines.slice(from), until = rest.findIndex((line) => !line.startsWith("  "));
  return from === 0 ? [] : rest.slice(0, until < 0 ? undefined : until).map((line) => { const at = line.indexOf(":"); return [line.slice(0, at).trim().toLowerCase(), line.slice(at + 1).trim()]; });
}

const isAddress = (address: string): boolean => /^https:\/\/[^/\s]+$|^http:\/\/127\.0\.0\.1:\d+$/.test(address); // the second for our tests
const ask = (url: string): Promise<Response> => fetch(url, { headers: { "user-agent": USER_AGENT }, redirect: "manual", signal: AbortSignal.timeout(30_000) });
const HIDES = /\bnoindex\b|\bnone\b/i;

export async function lookAtSite(address: string, dir: string, second?: string, hidden = false): Promise<string[]> {
  if (!isAddress(address) || (second !== undefined && !isAddress(second))) return ["the address must be full, begin with https:// and have no path"];
  const lost = join(dir, "404.html"), files = filesIn(dir).filter((path) => path !== "404.html"), rules = existsSync(join(dir, "_headers")) ? headersForAll(readFileSync(join(dir, "_headers"), "utf8")) : [];
  if (files.length === 0 || rules.length === 0) return [`${dir}: holds no built site with its _headers`];
  const hides = rules.some(([name]) => name === "x-robots-tag");
  if (hidden && !hides) return [`${dir}: is a trial, but was not built to hide itself from search engines`];
  if (hides && !hidden) return [`${dir}: was built without an address, so it hides itself from search engines`];
  const out: string[] = [];
  const tryOne = async (at: string, look: () => Promise<string[]>) => { try { out.push(...(await look()).map((what) => `${at}: ${what}`)); } catch (error) { out.push(`${at}: no answer: ${error instanceof Error ? error.message : String(error)}`); } };

  for (const file of files) {
    const path = `/${file.replace(/(^|\/)index\.html$/, "$1")}`;
    await tryOne(path, async () => {
      const response = await ask(address + path);
      if (response.status !== 200) { await response.body?.cancel(); return [`HTTP ${response.status}`]; }
      const body = Buffer.from(await response.arrayBuffer()), found = rules.filter(([name, value]) => response.headers.get(name) !== value).map(([name, value]) => `the header ${name} is ${JSON.stringify(response.headers.get(name))}, not ${JSON.stringify(value)}`);
      if (!hidden && HIDES.test(response.headers.get("x-robots-tag") ?? "")) found.push("the header x-robots-tag keeps search engines out");
      if (!hidden && file.endsWith(".html") && /<meta\s[^>]*name=["']?robots["']?[^>]*(?:noindex|none)/i.test(body.toString("utf8"))) found.push("asks search engines to stay away, in the page itself");
      if (!body.equals(readFileSync(join(dir, file)))) found.push("is not the file that was built: an older deploy, or the host changes pages");
      return found;
    });
  }
  await tryOne("a page that does not exist", async () => {
    const response = await ask(`${address}/no-such-page/at-all/`), body = Buffer.from(await response.arrayBuffer());
    if (response.status !== 404) return [`HTTP ${response.status}, not 404`];
    return existsSync(lost) && body.equals(readFileSync(lost)) ? [] : ["is not our 404.html"];
  });
  if (second !== undefined) await tryOne("the second address", async () => {
    const response = await ask(`${second}/`), to = response.headers.get("location"); await response.body?.cancel();
    const leadsHere = [301, 308].includes(response.status) && to !== null && new URL(to, second).origin === address;
    return leadsHere || HIDES.test(response.headers.get("x-robots-tag") ?? "") ? [] : ["does not say noindex, so search engines may list the site twice"];
  });
  return out;
}

const TRIES = 3, PAUSE_MS = 20_000;
if (import.meta.main) {
  // After a deploy the workflow says where the site went; by hand it is the site's own address.
  const [, , dir = "dist", second] = process.argv, { LIVE_ADDRESS, DEPLOY_TO } = process.env, address = LIVE_ADDRESS ?? SITE_ADDRESS, look = () => lookAtSite(address, dir, second, DEPLOY_TO === "trial");
  let found = await look();
  // A new deploy may take a moment to reach every machine of the host.
  for (let i = 1; i < TRIES && found.length > 0 && address !== ""; i++) { await new Promise((done) => setTimeout(done, PAUSE_MS)); found = await look(); }
  if (second === undefined) console.log("check-live: NOT CHECKED: the host's second address, as none was named");
  report("check-live", found, filesIn(dir).length, "files");
}
