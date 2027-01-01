// Every built page: that it is there, what its head says, that it loads nothing from outside, and that its figures are
// the data's, worked out here again. Reads DIST_DIR (or dist/), so build first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { charactersOf } from "../../share/cut-font.ts";
import { built, DIST, figures, file, filesIn, LANGS, mainOf, paths, signed, textOf, unescapeHtml, yearBefore, yen, type Lang } from "./dist.ts";

const { things, rate, index, groups, last, months } = figures(), PATHS = paths(months);
const pages = LANGS.flatMap((lang) => PATHS.map((path) => { const html = built(`${lang}/${path}index.html`), head = html.slice(0, html.indexOf("</head>")); return { at: `/${lang}/${path}`, lang, path, html, head, main: textOf(mainOf(html)).replace(/\s/g, "") }; }));
const page = (lang: Lang, path: string) => pages.find((one) => one.lang === lang && one.path === path)!;
const meta = (head: string, name: string) => [...head.matchAll(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`, "g"))].map(([, value]) => unescapeHtml(value!));
const link = (head: string, rel: string) => [...head.matchAll(new RegExp(`<link rel="${rel}"(?: hreflang="([^"]*)")? href="([^"]*)"`, "g"))].map(([, lang, href]) => [lang, href]);
const says = (at: string, main: string, words: string) => assert.ok(main.includes(words.replace(/\s/g, "")), `${at} does not say ${words}`);

test("every place is there in both languages, every month has its report, and nothing else is there", () => {
  assert.ok(months.length >= 95); assert.deepEqual(filesIn().filter((path) => path.endsWith(".html")), ["404.html", "index.html", ...pages.map(({ at }) => `${at.slice(1)}index.html`)].sort());
});
test("the page for a wrong address speaks both languages, leads home, hides, and works at any depth", () => {
  const html = built("404.html"), text = textOf(mainOf(html)); assert.match(text, /[ぁ-ん]/); assert.match(text, /[a-z]{4}/i); assert.doesNotMatch(html, /<script/);
  const hrefs = [...html.matchAll(/\s(?:href|src)="([^"]*)"/g)].map(([, to]) => to!); for (const home of ["/ja/", "/en/"]) assert.ok(hrefs.includes(home), home); for (const to of hrefs) assert.match(to, /^\/(?!\/)/, to);
  assert.equal(meta(html, "robots").length, 1); assert.match(meta(html, "robots")[0]!, /^noindex/); assert.deepEqual([...link(html, "canonical"), ...link(html, "alternate"), ...meta(html, "og:url"), ...meta(html, "og:image")], []);
});
test("each page has its language, a title and a description of its own", () => {
  for (const { at, lang, html, head } of pages) {
    assert.match(html, new RegExp(`<html lang="${lang}"`), at); const title = /<title>([^<]+)<\/title>/.exec(head)?.[1]; assert.ok(title, at);
    const [description, ...more] = meta(head, "description"); assert.ok(description && more.length === 0 && description.length <= 200, at); assert.equal(/[぀-ヿ]/.test(description), lang === "ja", at);
    assert.deepEqual([meta(head, "og:description"), meta(head, "og:type"), meta(head, "og:locale"), meta(head, "twitter:card")], [[description], ["website"], [lang === "ja" ? "ja_JP" : "en_GB"], ["summary_large_image"]], at); assert.ok(meta(head, "og:title")[0], at);
  }
  const titles = pages.filter(({ path }) => path !== "reports/").map(({ head }) => /<title>([^<]+)/.exec(head)![1]); assert.equal(new Set(titles).size, titles.length, "two pages have the same title");
});
test("what needs the full address is on every page once there is one, and on none before", () => {
  const origin = link(page("en", "").head, "canonical")[0]?.[1]?.replace(/\/en\/$/, "") ?? null;
  for (const { at, lang, path, head } of pages) {
    const names = ["og:image", "og:image:width", "og:image:height", "og:image:alt", "og:url"]; assert.deepEqual(meta(head, "robots"), origin === null ? ["noindex, nofollow"] : [], at);
    if (origin === null) { assert.deepEqual([...link(head, "canonical"), ...link(head, "alternate"), ...names.flatMap((name) => meta(head, name))], [], at); continue; }
    const main = path === "reports/" ? `reports/${last}/` : path; // the newest report stands at two addresses
    assert.deepEqual(link(head, "canonical"), [[undefined, `${origin}/${lang}/${main}`]], at); assert.deepEqual(meta(head, "og:url"), [`${origin}/${lang}/${main}`], at); assert.deepEqual(meta(head, "og:image"), [`${origin}/share-${lang}.png`], at);
    assert.deepEqual(link(head, "alternate").sort(), LANGS.map((to) => [to, `${origin}/${to}/${main}`]), at);
  }
  const headers = built("_headers"); assert.equal(/^\/\*\n(?:  .+\n)*  X-Robots-Tag: noindex, nofollow/.test(headers), origin === null); assert.equal(/workers\.dev\/\*\n  X-Robots-Tag: noindex$/m.test(headers), origin !== null && !origin.endsWith(".workers.dev"));
});
test("the toggle leads to the same page in the other language, and the menu says where one is", () => {
  for (const { at, lang, path, html } of pages) {
    const toggle = /<div id="lang"[\s\S]*?<\/div>/.exec(html)?.[0] ?? "", nav = /<nav\b[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "", hrefs = (part: string) => [...part.matchAll(/<a\b[^>]*\shref="([^"]*)"[^>]*>/g)].map(([tag, href]) => [href, /aria-current=/.test(tag)]);
    assert.deepEqual(hrefs(toggle).sort(), LANGS.map((to) => [`/${to}/${path}`, to === lang]), at);
    assert.deepEqual(hrefs(nav), ["", "prices/", "tools/", "reports/", "about/"].map((to) => [`/${lang}/${to}`, to === "" ? path === "" : path.startsWith(to)]), at);
  }
});
test("the root shows both languages without a script, and its script sends the visitor on", () => {
  const root = built("index.html"), links = [...root.matchAll(/<a\b[^>]*\shref="([^"]*)"/g)].map(([, href]) => href).sort(); assert.deepEqual(links, ["/en/", "/ja/"]); assert.match(root, /<script[^>]* src="\/_astro\//); assert.match(root, /<title>[^<]+</);
});
test("no script or style stands in a page, and nothing is loaded from outside", () => {
  for (const { at, html } of [...pages, { at: "/", html: built("index.html") }]) {
    assert.doesNotMatch(html, /<style|\sstyle="|\son\w+="|javascript:/i, at); for (const [tag] of html.matchAll(/<script\b[^>]*>/g)) assert.match(tag, /\ssrc="\/_astro\/[^"]+"/, at);
    for (const [tag] of html.matchAll(/<(?:link|img|source|iframe|object|embed|video|audio|image|form)\b[^>]*>/g)) if (!/rel="(?:canonical|alternate)"/.test(tag)) assert.doesNotMatch(tag, /(?:href|src|srcset|action|data)="(?:https?:)?\/\//, `${at}: ${tag}`);
  }
});

// --- figures ---------------------------------------------------------------------------

const change = (at: Map<string, number>, month: string) => (at.get(month)! / at.get(yearBefore(month))! - 1) * 100;
/** The survey priced the same product all year. */
const same = ({ changes }: { changes: string[] }, month: string, from = yearBefore(month)) => !changes.some((one) => one <= month && one > from);
test("every report: the dollar, the price index and its ten groups, a year on", () => {
  for (const month of months.filter((one) => one >= "2020-01")) for (const lang of LANGS) {
    const { at, main } = page(lang, `reports/${month}/`), now = Math.round(rate.get(month)!), was = Math.round(rate.get(yearBefore(month))!);
    says(at, main, lang === "ja" ? `1ドルは${now}円` : `A dollar cost ¥${now}`); if (now !== was) says(at, main, lang === "ja" ? `${Math.abs(now - was)}円の円${now > was ? "安" : "高"}` : `¥${Math.abs(now - was)} ${now > was ? "more" : "less"} than a year before`);
    says(at, main, lang === "ja" ? `1年で${signed(change(index, month), 1)}` : `All prices in Japan: ${signed(change(index, month), 1)} in a year`);
    for (const group of groups) says(at, main, `${signed(change(group.at, month), 1)}`); // the names are cut short on the page
  }
});
test("every report: how many things rose, and the biggest rise and fall with both prices", () => {
  for (const month of months.filter((one) => one >= "2020-01")) for (const lang of LANGS) {
    const { at, main } = page(lang, `reports/${month}/`), like = things.filter((thing) => same(thing, month)).map((thing) => ({ thing, by: change(thing.at, month) })), up = like.filter(({ by }) => by > 1).length;
    says(at, main, lang === "ja" ? `${like.length}品のうち${up}品が` : `${up} of ${like.length} things rose by more than 1%`);
    const ends = like.filter(({ thing }) => !["electricity", "gas"].includes(thing.id)).sort((a, b) => a.by - b.by); // bills never lead over a year
    for (const { thing, by } of [ends[0]!, ends.at(-1)!]) { says(at, main, `${thing.name[lang]}${lang === "ja" ? "は" : ":"}`); says(at, main, signed(by)); for (const one of [month, yearBefore(month)]) says(at, main, yen(thing.at.get(one)! * thing.share[lang], lang)); }
  }
});
test("the first page names the newest month, and its headline the year's biggest rise and fall", () => {
  const ends = things.filter((thing) => same(thing, last) && !["electricity", "gas"].includes(thing.id)).map((thing) => ({ thing, by: change(thing.at, last) })).sort((a, b) => a.by - b.by);
  for (const lang of LANGS) {
    const { at, main } = page(lang, ""), headline = textOf(/<h1\b[\s\S]*?<\/h1>/.exec(page(lang, "").html)?.[0] ?? "");
    for (const { thing, by } of [ends[0]!, ends.at(-1)!]) { assert.ok(headline.toLowerCase().includes(thing.name[lang].toLowerCase()), `${at}: ${headline}`); assert.ok(headline.includes(`${Math.abs(Math.round(by))}%`), `${at}: ${headline}`); }
    says(at, main, yen(rate.get(last)!, lang)); says(at, main, lang === "ja" ? `${last.slice(0, 4)}年${Number(last.slice(5))}月` : new Date(`${last}-01T00:00:00Z`).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }));
  }
});
test("the first page: each balloon says its thing's price and its change in a year, as the data have them", () => {
  for (const lang of LANGS) {
    const { at, html } = page(lang, ""), labels = [...html.matchAll(/<a class="up" data-id="([^"]+)"[^>]*\saria-label="([^"]*)"/g)].map(([, id, label]) => [id, unescapeHtml(label!)]);
    const due = things.map((thing) => { const by = same(thing, last) ? signed(change(thing.at, last)) : { en: "item changed", ja: "品目変更" }[lang], now = yen(thing.at.get(last)! * thing.share[lang], lang); return [thing.id, lang === "ja" ? `: ${by}、いま${now}` : `: ${by}, now ${now}`, thing.name[lang]] as const; });
    assert.equal(labels.length, due.length, at);
    for (const [id, figures, name] of due) { const label = labels.find(([one]) => one === id)?.[1] ?? ""; assert.ok(label.startsWith(name) && label.endsWith(figures), `${at}: "${label}" should be ${name} … ${figures}`); }
  }
});
test("the table on Prices: each thing's price, its change in a year and since 2019, as the data have them", () => {
  for (const lang of LANGS) {
    const { at, html } = page(lang, "prices/"), table = /<section\b[^>]*class="[^"]*\bevery\b[^"]*"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? "", rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map(([, row]) => [...row!.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/g)].map(([, cell]) => textOf(cell!).trim())).slice(1);
    const changed = { en: "item changed", ja: "品目変更" }[lang], mean = (all: Map<string, number>) => { const year = [...all].filter(([month]) => month.startsWith("2019")).map(([, value]) => value); return year.reduce((a, b) => a + b) / year.length; };
    assert.equal(rows.length, things.length, at);
    for (const thing of things) {
      const now = thing.at.get(last)!, row = rows.find(([name]) => name!.startsWith(thing.name[lang])); assert.ok(row, `${at}: ${thing.id}`);
      assert.deepEqual(row.slice(1), [yen(now * thing.share[lang], lang), same(thing, last) ? signed(change(thing.at, last)) : changed, same(thing, last, "2019-12") ? signed((now / mean(thing.at) - 1) * 100) : changed], `${at}: ${thing.id}`);
    }
  }
});
test("the page Prices shows all things by name, and figures without a script", () => { for (const lang of LANGS) { const { at, main, html } = page(lang, "prices/"); for (const { name } of things) says(at, unescapeHtml(html).replace(/\s/g, ""), name[lang]); assert.match(main, /[+−]\d+%/); } });
test("each tool answers in figures without a script, and says that it is no advice", () => {
  for (const lang of LANGS) for (const name of ["inflation", "savings", "invest", "loan"]) { const { at, html, main } = page(lang, `tools/${name}/`); assert.match(textOf(/<h1\b[\s\S]*?<\/h1>/.exec(html)?.[0] ?? ""), /\d/, at); says(at, main, lang === "ja" ? "助言ではありません" : "not advice"); }
});

// --- files -----------------------------------------------------------------------------

const refs = (text: string, pattern: RegExp) => [...new Set([...text.matchAll(pattern)].map((found) => found[1]!))];
test("a first visit is at most 250 KB, on the first page and in every place, in both languages", () => {
  for (const { at, html } of pages.filter(({ path }) => !/^reports\/\d/.test(path) || path.includes(last))) {
    const sheets = refs(html, /<link rel="stylesheet" href="([^"]+)"/g), scripts = new Set(refs(html, /<script[^>]* src="([^"]+)"/g)); // a script brings the ones it imports
    for (const path of scripts) for (const other of refs(built(path), /(?:from|import)\s*\(?["'`](\.\/[^"'`]+\.js)["'`]/g)) scripts.add(`/_astro/${other.slice(2)}`);
    const fonts = refs(sheets.map(built).join("\n"), /url\("?([^")]+\.woff2)"?\)/g), packed = [html, ...sheets.map(file), ...[...scripts].map(file)].reduce((sum, one) => sum + gzipSync(one).length, 0);
    const all = packed + fonts.reduce((sum, path) => sum + file(path).length, 0); assert.ok(all <= 250_000, `${at}: ${Math.round(all / 1000)} KB`);
  }
});
test("fonts are the site's own files, show text before they arrive, and come with their licence", () => {
  const css = filesIn().filter((path) => path.endsWith(".css")).map(built).join("\n"), faces = [...css.matchAll(/@font-face\s*\{[^}]*\}/g)].map(String); assert.ok(faces.length >= 2, "Archivo and a Japanese face");
  for (const face of faces) { const [path] = refs(face, /url\("?([^")]+)"?\)/g); assert.match(path!, /^\/fonts\/.+\.woff2$/); assert.equal(file(path!).subarray(0, 4).toString(), "wOF2"); assert.match(face, /font-display:\s*(swap|optional|fallback)/); }
  const used = new Set(faces.map((face) => refs(face, /url\("?([^")]+)"?\)/g)[0]!.slice(1))); for (const path of filesIn().filter((one) => one.startsWith("fonts/") && one.endsWith(".woff2"))) assert.ok(used.has(path), `${path} is not used`);
  const licences = filesIn().filter((one) => /^fonts\/LICENSE/.test(one)); assert.ok(licences.length >= 2); for (const path of licences) assert.match(built(path), /SIL OPEN FONT LICENSE/i);
});
test("the Japanese font holds every Japanese character of the pages, of the code that writes them and of the data", () => {
  const held = new Set(readFileSync("share/site-ja.txt", "utf8")), all = charactersOf([DIST, "src", "data/things"]); assert.ok(all.length > 300); assert.deepEqual(all.filter((one) => !held.has(one)), [], "cut the font anew: share/cut-font.ts");
});
test("the pictures for shared links: 1200 x 630, under 100 KB, and nothing in them but the picture", () => {
  for (const lang of LANGS) {
    const png = file(`share-${lang}.png`), kinds = new Set<string>(); assert.equal(png.subarray(1, 4).toString(), "PNG"); assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]); assert.ok(png.length < 100_000, `${png.length}`);
    let at = 8; while (at < png.length) { kinds.add(png.toString("latin1", at + 4, at + 8)); at += 12 + png.readUInt32BE(at); } assert.equal(at, png.length); for (const kind of kinds) assert.ok(["IHDR", "PLTE", "sRGB", "IDAT", "IEND"].includes(kind), kind);
  }
});
test("nothing of the old site is left: no pay, no minutes of work, no question", () => { for (const { at, main } of pages.filter(({ path }) => !path.startsWith("about/"))) assert.doesNotMatch(main, /minutesofwork|分の労働|時給|賃金|hourlypay/i, at); });
test("the Bank of Japan's credit stands on the page About, in the bank's own words for each language", () => {
  const about = (lang: string) => readFileSync(`${DIST}/${lang}/about/index.html`, "utf8").replaceAll("&quot;", '"');
  assert.ok(about("ja").includes("このサービスは、日本銀行時系列統計データ検索サイトのAPI機能を使用しています。サービスの内容は日本銀行によって保証されたものではありません。"));
  assert.ok(about("en").includes('This service uses the API provided by the "Bank of Japan Time-Series Data Search." The Bank of Japan does not guarantee the content of the service.'));
});
