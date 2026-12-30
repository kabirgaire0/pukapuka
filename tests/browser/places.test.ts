// Every place in a real Chrome, in both languages: that it fits the screen, answers to finger, mouse and keys, keeps
// what is one's own, and sends nothing. Reads DIST_DIR (or dist/) and DATA_DIR (or data/): build first.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { figures, file, LANGS, signed, TOOLS, yen, type Lang } from "../dist/dist.ts";
import { SIZES } from "../../src/about/how-built.ts";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch, serve, tooWide, type Browser, type Page, type Screen } from "./browser.ts";

const PHONE = { width: 390, height: 844 }, DESK = { width: 1280, height: 800 }, { things, rate, last, months } = figures();
const PLACES = ["", "prices/", "tools/", ...TOOLS.map((name) => `tools/${name}/`), "reports/", "reports/2024-06/", "about/", "about/how-built/"], other = (lang: Lang): Lang => (lang === "en" ? "ja" : "en");
let browser: Browser, site: Awaited<ReturnType<typeof serve>>;
before(async () => { site = await serve(process.env.DIST_DIR ?? "dist", "public/_headers"); browser = await launch(); });
after(async () => { await browser?.close(); site?.close(); });

/** Opens a page, and at the end checks what holds for every visit: a quiet console, and no request but for our own files. */
const using = (what: string, path: string, screen: Screen, use: (page: Page) => Promise<void>) => test(`${path}: ${what}`, { timeout: 60_000 }, async () => {
  const page = await browser.open(site.origin + path, screen);
  try { await use(page); assert.deepEqual(page.messages, []); assertOwn(page); } finally { await page.close(); }
});
/** Our own files, by their plain names: an entry in a request would leave the device. */
const assertOwn = (page: Page) => { for (const url of page.requests) { const { origin, pathname, search } = new URL(url); assert.equal(origin, site.origin, url); if (!pathname.endsWith("/prices/")) assert.equal(search, "", url); } };
const text = (page: Page, selector: string): Promise<string> => page.evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent.replace(/\\s+/g, " ").trim()`);
const show = (page: Page, selector: string) => page.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: "center", behavior: "instant" })`);
const tap = async (page: Page, selector: string) => { await show(page, selector); await page.touch(await page.middle(selector)); };
const at = (page: Page): Promise<string> => page.evaluate("location.pathname"), stored = (page: Page, key: string) => page.evaluate(`JSON.parse(localStorage.getItem("money.${key}"))`);
/** The toggle, and the wait until the other language stands there. */
const turn = async (page: Page, to: Lang) => { await page.evaluate("scrollBy(0, 0)"); await page.evaluate(`document.querySelector('#lang a[lang="${to}"]').click()`); await page.until(`document.documentElement.lang === "${to}"`); };
/** All visible words, for "nothing changed". */
const words = (page: Page): Promise<string> => page.evaluate(`document.querySelector("#main").innerText.replace(/\\s+/g, " ")`);

for (const lang of LANGS) for (const place of PLACES) {
  const path = `/${lang}/${place}`;
  for (const [width, height] of [[320, 640], [360, 740], [375, 667], [390, 844], [821, 900], [1280, 800]] as const) using(`at ${width} px nothing is wider than the screen`, path, { width, height, calm: true }, async (page) => {
    assert.ok(await page.evaluate(`document.querySelector("#main").getBoundingClientRect().height > 200`)); assert.deepEqual(await page.evaluate(tooWide(width)), []);
  });
  using("without scripts the words and figures are there, and the toggle works", path, { ...PHONE, scripts: false }, async (page) => {
    assert.ok((await words(page)).length > 80); if (!place.startsWith("about")) assert.match(await words(page), /\d%|¥\d|\d円/);
    assert.deepEqual(await page.evaluate(tooWide(390)), []); assert.equal(await page.evaluate(`document.querySelector('#lang a[lang="${other(lang)}"]').pathname`), `/${other(lang)}/${place}`);
  });
  using("the toggle keeps the place and how far one had scrolled, and is remembered", path, PHONE, async (page) => {
    await page.evaluate("scrollTo(0, 120)"); const scrolled = await page.evaluate("scrollY"); await turn(page, other(lang));
    assert.equal(await at(page), `/${other(lang)}/${place}`); assert.equal(await stored(page, "lang"), other(lang)); await page.until(`Math.abs(scrollY - Math.min(${scrolled}, document.documentElement.scrollHeight - innerHeight)) <= 2`);
    await page.go(`${site.origin}/`); await page.until(`location.pathname === "/${other(lang)}/"`);
  });
}

for (const [languages, leads] of [["ja,en;q=0.9", "ja"], ["en-US,en", "en"], ["fr,ja;q=0.8,en;q=0.5", "ja"], ["fr,de", "en"]] as const) using(`a browser that asks for ${languages} comes to /${leads}/`, "/", { ...PHONE, languages }, async (page) => {
  await page.until(`location.pathname === "/${leads}/"`); await turn(page, other(leads)); await page.go(`${site.origin}/`); await page.until(`location.pathname === "/${other(leads)}/"`);
});
using("the root shows both languages without scripts", "/", { ...PHONE, scripts: false }, async (page) => assert.deepEqual(await page.evaluate(`[...document.querySelectorAll("a")].map((a) => a.pathname).sort()`), ["/en/", "/ja/"]));

test("a line about a coming date says today on the day itself, and goes once that day has passed in Japan", async () => {
  const copy = mkdtempSync(join(tmpdir(), "dates-")), day = (ahead: number) => new Date(Date.now() + 9 * 3_600_000 + ahead * 86_400_000).toISOString().slice(0, 10); cpSync(process.env.DIST_DIR ?? "dist", copy, { recursive: true });
  const put = (date: string) => { let n = 0; for (const path of readdirSync(copy, { recursive: true, encoding: "utf8" }).filter((one) => one.endsWith(".html"))) { const html = readFileSync(join(copy, path), "utf8"); writeFileSync(join(copy, path), html.replace(/data-until="[^"]*"/g, () => (n++, `data-until="${date}"`))); } return n; };
  const there = await serve(copy, "public/_headers");
  try { for (const [date, stands] of [[day(-1), false], [day(0), true], [day(1), true]] as const) {
    assert.ok(put(date) > 0);
    for (const place of ["en/", "ja/", `en/reports/${last}/`]) { const page = await browser.open(`${there.origin}/${place}`, PHONE); const texts: string[] = await page.evaluate(`[...document.querySelectorAll("[data-until]")].map((e) => e.textContent.trim())`); await page.close(); assert.ok(texts.length > 0, place); const said = `${place}, ${date}: ${texts.join(" | ")}`;
      assert.ok(texts.every((one) => (one !== "") === stands), said); for (const one of texts) if (stands) assert.equal(/today|きょう|本日/.test(one), date === day(0), said); } // "New prices on 22 January" is no use on 22 January
  } } finally { there.close(); rmSync(copy, { recursive: true, force: true }); }
});
test("how-built gives the weight and the requests of a first visit in Japanese as Chrome sees them, to a fifth", async () => {
  const page = await browser.open(`${site.origin}/ja/`, { ...PHONE, languages: "ja" }); await page.evaluate("document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 300)))");
  const paths = [...new Set(page.requests.map((url) => new URL(url).pathname))], weight = paths.reduce((sum, path) => { const bytes = file(path.endsWith("/") ? `${path}index.html` : path); return sum + (path.endsWith(".woff2") ? bytes.length : gzipSync(bytes).length); }, 0) / 1000;
  await page.close(); assert.ok([[SIZES.weight, weight], [SIZES.requests, paths.length]].every(([said, now]) => Math.abs(said! - now!) <= said! / 5), `measured: ${Math.round(weight)} KB in ${paths.length} requests (${paths.join(" ")}); SIZES has ${SIZES.weight} and ${SIZES.requests}`);
});

for (const lang of LANGS) {
  // ---- This month
  const START = ["milk", "eggs", "bread", "rice", "butter"], priceOf = (id: string) => { const { at, share } = things.find((one) => one.id === id)!; return at.get(last)! * share[lang]; }, cost = (ids: string[]) => yen(ids.reduce((sum, id) => sum + priceOf(id), 0), lang);
  const chosen = (page: Page): Promise<string[]> => page.evaluate(`[...document.querySelectorAll(".picks button")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.id).sort()`);
  using("the basket costs what its things cost, keeps a choice, and takes it to the other language", `/${lang}/`, { ...PHONE, calm: true }, async (page) => {
    assert.deepEqual(await chosen(page), START.toSorted()); assert.equal(await text(page, ".bask strong"), cost(START));
    await tap(page, '.picks button[data-id="beer"]'); await tap(page, '.picks button[data-id="rice"]'); const mine = ["milk", "eggs", "bread", "butter", "beer"];
    assert.deepEqual(await chosen(page), mine.toSorted()); assert.equal(await text(page, ".bask strong"), cost(mine)); assert.deepEqual((await stored(page, "basket")).toSorted(), mine.toSorted());
    await page.go(`${site.origin}/${lang}/`); assert.deepEqual(await chosen(page), mine.toSorted()); assert.equal(await text(page, ".bask strong"), cost(mine));
    await turn(page, other(lang)); assert.deepEqual(await chosen(page), mine.toSorted());
  });
  using("the board changes with month, year and 2019, and the toggle keeps the choice", `/${lang}/`, { ...DESK, calm: true }, async (page) => {
    const heads = new Set([await text(page, "h1")]), pressed = () => page.evaluate(`[...document.querySelectorAll(".air .seg button")].find((b) => b.getAttribute("aria-pressed") === "true").dataset.b`);
    assert.equal(await pressed(), "12"); for (const back of ["1", "2019"]) { await tap(page, `.seg button[data-b="${back}"]`); assert.equal(await pressed(), back); heads.add(await text(page, "h1")); }
    assert.equal(heads.size, 3); await turn(page, other(lang)); assert.equal(await pressed(), "2019");
  });
  using("the board's things stand at the change of the year", `/${lang}/`, { ...DESK, calm: true }, async (page) => {
    const shown: [string, string][] = await page.evaluate(`[...document.querySelectorAll(".up")].filter((e) => e.checkVisibility()).map((e) => [e.dataset.id, e.textContent + (e.getAttribute("aria-label") ?? "")])`), before = `${Number(last.slice(0, 4)) - 1}${last.slice(4)}`;
    const like = things.filter(({ changes }) => !changes.some((month) => month > before && month <= last)); assert.deepEqual(shown.map(([id]) => id).sort(), like.map(({ id }) => id).sort());
    for (const [id, said] of shown) { const { at } = like.find((one) => one.id === id)!; assert.ok(said.includes(signed((at.get(last)! / at.get(before)! - 1) * 100)), `${id}: ${said}`); }
  });

  // ---- Prices
  const PRICES = `/${lang}/prices/?i=milk,beer&m=yen&y=2021`, pick = (page: Page): Promise<string[]> => page.evaluate(`[...document.querySelectorAll(".thing")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.id).sort()`);
  using("a link opens its things, and the figures are the data's", PRICES, { ...PHONE, calm: true }, async (page) => {
    assert.deepEqual(await pick(page), ["beer", "milk"]); const read = await text(page, ".read"); for (const id of ["milk", "beer"]) assert.ok(read.includes(yen(priceOf(id), lang)), read);
  });
  using("arrow keys move through the months, and the toggle keeps month, things and address", PRICES, { ...DESK, calm: true }, async (page) => {
    await page.evaluate(`document.querySelector(".plot").focus()`); for (let i = 0; i < 5; i++) await page.press("ArrowLeft"); const month = months.at(-6)!, { at: milk } = things.find(({ id }) => id === "milk")!;
    assert.ok((await text(page, ".read")).includes(yen(milk.get(month)!, lang))); await turn(page, other(lang));
    assert.deepEqual(await pick(page), ["beer", "milk"]); assert.ok((await text(page, ".read")).includes(yen(milk.get(month)!, other(lang))), await text(page, ".read")); assert.match(await page.evaluate("decodeURIComponent(location.search)"), /i=milk,beer&m=yen&y=2021/);
  });
  using("a thing can be added, the US shown, and the numbers read", `/${lang}/prices/`, { ...PHONE, calm: true }, async (page) => {
    const before = await pick(page); await tap(page, '.thing[data-id="yen"]'); assert.deepEqual(await pick(page), [...before, "yen"].sort()); assert.ok((await text(page, ".read")).length > 0);
    await tap(page, ".us"); assert.match(await page.evaluate("location.search"), /us=1/); await tap(page, ".tab"); assert.ok(await page.evaluate(`document.querySelectorAll(".nums tr").length > 80`)); assert.deepEqual(await page.evaluate(tooWide(390)).then((all: string[]) => all.filter((one) => !/^T[DHR]|^TABLE|^TBODY/.test(one))), []);
    await turn(page, other(lang)); assert.ok(await page.evaluate(`document.querySelectorAll(".nums tr").length > 80`), "the numbers stay open");
  });
  using("an address full of nonsense opens the page all the same", `/${lang}/prices/?i=gold,%3Cimg%20src=x%3E,milk&m=euro&y=9999&us=2`, PHONE, async (page) => { assert.deepEqual(await pick(page), ["milk"]); assert.equal(await page.evaluate(`document.querySelectorAll("#main img").length`), 0); });

  // ---- Reports
  using("the months before and after are a step away, and the toggle keeps the month", `/${lang}/reports/`, DESK, async (page) => {
    assert.ok((await text(page, "h1")).includes(last.slice(0, 4))); await tap(page, ".prev"); await page.until(`location.pathname === "/${lang}/reports/${months.at(-2)}/"`);
    await turn(page, other(lang)); assert.equal(await at(page), `/${other(lang)}/reports/${months.at(-2)}/`); await tap(page, ".nxt"); await page.until(`location.pathname === "/${other(lang)}/reports/${last}/"`); assert.equal(await page.evaluate(`document.querySelector(".nxt").hasAttribute("href")`), false);
  });

  // ---- Tools
  const OWN: Record<string, [address: string, control: string]> = { inflation: ["#y=10&w=50-80-12-5-9-11-30-0-25-20", ".t-col"], savings: ["#a=3000000&r=0.1&p=3&y=30&t=0", "input[name=y]"], invest: ["#m=30000&b=1000000&s=2&y=25&r=5&d=6&p=1&t=1", "input[name=r]"], loan: ["#a=45000000&y=35&r=0.5&n=1.5&f=6", "input[name=n]"] };
  for (const [name, [address, control]] of Object.entries(OWN)) {
    const path = `/${lang}/tools/${name}/`, hold = `document.querySelector(${JSON.stringify(control)}).focus()`, result = (page: Page) => text(page, "h1");
    using("keys change the result; it is kept, survives the toggle, and Reset clears it", path, { ...DESK, calm: true }, async (page) => {
      const start = await result(page); assert.equal(await stored(page, `tool.${name}`), null, "opening keeps nothing");
      await page.evaluate(hold); for (let i = 0; i < 6; i++) await page.press("ArrowRight"); const mine = await result(page); assert.notEqual(mine, start);
      const kept = await stored(page, `tool.${name}`); assert.ok(kept); await turn(page, other(lang)); assert.deepEqual(await stored(page, `tool.${name}`), kept); await turn(page, lang); assert.equal(await result(page), mine);
      await page.go("about:blank"); await page.go(site.origin + path); assert.equal(await result(page), mine, "on the next visit");
      await tap(page, ".t-reset"); assert.equal(await result(page), start); assert.equal(await stored(page, `tool.${name}`), null); await page.go("about:blank"); await page.go(site.origin + path); assert.equal(await result(page), start, "after Reset");
    });
    using("somebody's link shows their entries and leaves one's own alone", path, { ...PHONE, calm: true }, async (page) => {
      await page.evaluate(hold); for (let i = 0; i < 3; i++) await page.press("ArrowRight"); const mine = await result(page), kept = await stored(page, `tool.${name}`);
      await page.go("about:blank"); await page.go(site.origin + path + address); const theirs = await result(page); assert.notEqual(theirs, mine); assert.deepEqual(await stored(page, `tool.${name}`), kept);
      await turn(page, other(lang)); assert.deepEqual(await stored(page, `tool.${name}`), kept); await turn(page, lang); assert.equal(await result(page), theirs, "their entries survive the toggle");
      await page.go("about:blank"); await page.go(site.origin + path); assert.equal(await result(page), mine);
    });
    using("nonsense in the address or in what is kept opens the tool all the same", `${path}#a=NaN&y=-1&w=x-y&r=1e99&%3Cb%3E`, PHONE, async (page) => {
      assert.match(await result(page), /\d/); for (const bad of ['"x"', "{", '{"a":"<img src=x>","y":{},"w":7}', "[1]"]) { await page.evaluate(`localStorage.setItem("money.tool.${name}", ${JSON.stringify(bad)})`); await page.go("about:blank"); await page.go(site.origin + path); assert.match(await result(page), /\d/, bad); }
    });
  }

  // Long figures: the biggest entries each tool takes, where the labels at the end of the line have least room.
  const MOST: Record<string, string> = { inflation: "#y=20&w=500-500-500-500-500-500-500-500-500-500", savings: "#a=100000000&r=5&p=-1&y=40&t=0", invest: "#m=500000&b=3000000&s=100000000&y=40&r=10&d=6&p=0&t=0", loan: "#a=100000000&y=50&r=5&n=10&f=2" };
  for (const [name, address] of Object.entries(MOST)) for (const [width, height] of [[320, 640], [390, 844], [821, 900], [1024, 768]] as const) using(`with its biggest figures nothing is wider than ${width} px`, `/${lang}/tools/${name}/${address}`, { width, height, calm: true }, async (page) => { await page.evaluate("document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 100)))"); assert.deepEqual(await page.evaluate(tooWide(width)), []); });
  // The columns of "My inflation" can end behind the chart, inside the page, where the test above sees nothing.
  for (const width of [320, 390, 821, 1024, 1200, 1280]) for (const address of ["", MOST.inflation!]) using(`${address ? "with its biggest figures" : "at the start"} the last column ends inside its half at ${width} px`, `/${lang}/tools/inflation/${address}`, { width, height: 800, calm: true }, async (page) => {
    await page.evaluate("document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 100)))");
    const past = await page.evaluate(`(() => { const all = [...document.querySelectorAll(".t-col")].map((one) => one.getBoundingClientRect().right); return all.length === 0 ? 999 : Math.max(...all) - document.querySelector(".t-cols").getBoundingClientRect().right; })()`) as number; assert.ok(past <= 0.5, `${past} px past`);
  });

  // ---- For everybody
  using("Tab reaches menu, toggle and every control, each with a name and a visible mark", `/${lang}/`, DESK, async (page) => {
    const seen = new Set<string>(); for (let i = 0; i < 80; i++) { await page.press("Tab"); const one = await page.evaluate(`(() => { const e = document.activeElement; if (!e || e === document.body) return null; const s = getComputedStyle(e), box = e.getBoundingClientRect(); return { tag: e.tagName + (e.getAttribute("href") ?? e.dataset.id ?? e.dataset.b ?? e.type ?? ""), name: (e.getAttribute("aria-label") ?? "") + e.textContent.trim() + (e.labels?.[0]?.textContent ?? ""), mark: s.outlineStyle !== "none" || s.boxShadow !== "none", seen: box.width > 0 }; })()`); if (!one) break; assert.ok(one.name, one.tag); assert.ok(one.mark, `${one.tag}: no mark`); assert.ok(one.seen, one.tag); seen.add(one.tag); }
    for (const tag of [`A/${lang}/prices/`, `A/${other(lang)}/`, "BUTTON1", "BUTTONmilk", "INPUTrange"]) assert.ok(seen.has(tag), `${tag} is not reached: ${[...seen].join(" ")}`);
  });
  for (const place of ["prices/", `reports/${last}/`, "tools/loan/"]) using("the notes open and close with keys, and the focus returns", `/${lang}/${place}`, DESK, async (page) => {
    const button = place.startsWith("tools") ? "[data-info]" : ".i, [data-info]", open = () => page.evaluate(`document.querySelector("#info").open`); await page.evaluate(`document.querySelector("${button}").focus()`);
    await page.press("Enter"); assert.equal(await open(), true); assert.ok((await text(page, "#info div")).length > 60); await page.press("Escape"); assert.equal(await open(), false); assert.ok(await page.evaluate(`document.activeElement.matches("${button}")`)); await page.press("Enter"); await tap(page, "#info .go"); assert.equal(await open(), false);
  });
  for (const place of ["", "prices/", "tools/savings/", "reports/"]) using("who wants less motion gets the end at once", `/${lang}/${place}`, { ...DESK, calm: true }, async (page) => {
    const first = await words(page), look = `JSON.stringify([...document.querySelectorAll("#main *")].map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y)]; }))`, where = await page.evaluate(look); await page.evaluate("new Promise((done) => setTimeout(done, 700))"); assert.equal(await words(page), first); assert.equal(await page.evaluate(look), where);
  });
  using("a coming month is news: who was here before is told, and a first visitor is not", `/${lang}/`, { ...PHONE, calm: true }, async (page) => {
    const first = await text(page, ".agenda"); assert.equal(await stored(page, "seen"), last); await page.evaluate(`sessionStorage.clear(), localStorage.setItem("money.seen", JSON.stringify("${months.at(-2)}"))`); // another day, another tab
    await page.go(`${site.origin}/${lang}/`); assert.notEqual(await text(page, ".agenda"), first); assert.equal(await stored(page, "seen"), last);
  });
  using("the yen's tile gives the month's rate", `/${lang}/`, PHONE, async (page) => assert.ok((await text(page, ".coin")).includes(yen(rate.get(last)!, lang))));
}
