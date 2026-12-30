// The take-home tool in a real Chrome, in both languages. The expected yen are not the site's: they are worker1's own
// sums from the offices' pages, made before the tool's code was opened (research/factcheck/takehome-review.md, 1).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { TOOLS } from "../../src/tools/list.ts";
import { LANGS, yen, type Lang } from "../dist/dist.ts";
import { launch, serve, type Browser, type Page } from "./browser.ts";

const PAYS = [3_000_000, 5_000_000, 6_600_000, 8_500_000, 12_000_000];
/** [aged 40 to 64, dependants] and what is left of each pay. */
const CASES: [a: 0 | 1, d: 0 | 1, left: number[]][] = [
  [0, 0, [2_399_972, 3_942_168, 5_081_032, 6_296_500, 8_561_796]], [0, 1, [2_454_872, 3_994_568, 5_152_832, 6_407_100, 8_683_996]],
  [1, 0, [2_378_500, 3_908_216, 5_037_500, 6_248_488, 8_498_340]], [1, 1, [2_433_400, 3_961_316, 5_109_300, 6_359_088, 8_620_540]],
];
const on = (TOOLS as readonly string[]).includes("takehome"), skip = on ? false : "the tool is switched off", PHONE = { width: 390, height: 844, calm: true }, KEY = "money.tool.takehome";
let browser: Browser, site: Awaited<ReturnType<typeof serve>>;
before(async () => { if (on) { site = await serve(process.env.DIST_DIR ?? "dist", "public/_headers"); browser = await launch(); } });
after(async () => { await browser?.close(); site?.close(); });

const LESS = { en: /10,000 more here leaves about ¥[\d,]+ less/, ja: /1万円増えると、?手取りは約[\d,]+円減ります/ }, other = (lang: Lang): Lang => (lang === "en" ? "ja" : "en");
const h1 = (page: Page): Promise<string> => page.evaluate(`document.querySelector("h1").textContent.replace(/\\s+/g, " ").trim()`), kept = (page: Page) => page.evaluate(`JSON.parse(localStorage.getItem("${KEY}"))`);
const using = (what: string, use: (page: Page, lang: Lang, path: string) => Promise<void>) => { for (const lang of LANGS) test(`/${lang}/tools/takehome/: ${what}`, { timeout: 60_000, skip }, async () => {
  const path = `${site.origin}/${lang}/tools/takehome/`, page = await browser.open(path, PHONE);
  try { await use(page, lang, path); assert.deepEqual(page.messages, []); for (const url of page.requests) { assert.equal(new URL(url).origin, site.origin); assert.equal(new URL(url).search, "", "entries leave the device"); } } finally { await page.close(); }
}); };
const tap = async (page: Page, selector: string) => { await page.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: "center", behavior: "instant" })`); await page.touch(await page.middle(selector)); };
const turn = async (page: Page, to: Lang) => { await page.evaluate(`document.querySelector('#lang a[lang="${to}"]').click()`); await page.until(`document.documentElement.lang === "${to}"`); };
const enter = (page: Page, given: string) => page.evaluate(`new Promise((done) => { location.hash = ${JSON.stringify(given)}; setTimeout(done, 60); })`);
const fresh = async (page: Page, url: string) => { await page.go("about:blank"); await page.go(url); };

using("the twenty cases, by the year and by the month", async (page, lang) => {
  for (const [a, d, all] of CASES) for (const [i, left] of all.entries()) for (const [u, shown] of [["y", Math.round(left / 1000) * 1000], ["m", Math.round(left / 12 / 100) * 100]] as const) {
    await enter(page, `p=${PAYS[i]}&a=${a}&d=${d}&u=${u}`); const says = await h1(page); assert.ok(says.includes(yen(shown, lang)), `pay ${PAYS[i]}, a ${a}, d ${d}, ${u}: ${says} should have ${yen(shown, lang)}`);
  }
});
using("both falls of the basic deduction are reached with a finger, with Enter and with the slider's arrow keys", async (page, lang) => {
  for (const at of [6_650_000, 8_500_000]) {
    const button = `.edge[data-p="${at}"]`, fall = async (how: string) => { assert.match(await h1(page), LESS[lang], `${at}, ${how}`); assert.equal((await kept(page)).p, at, how); }, away = () => enter(page, "p=5000000");
    await tap(page, button); await fall("finger");
    await away(); assert.doesNotMatch(await h1(page), LESS[lang]); await page.evaluate(`document.querySelector(${JSON.stringify(button)}).focus()`); await page.press("Enter"); await fall("Enter");
    await enter(page, `p=${at - 10_000}`); await page.evaluate(`document.querySelector("input[type=range]").focus()`); await page.press("ArrowRight"); await fall("arrow key");
  }
});
using("the steps before and after are a button away, and an exact pay can be typed", async (page, lang) => {
  const typed = async (text: string) => { await page.evaluate(`(() => { const e = document.querySelector("#exact"); e.value = ${JSON.stringify(text)}; e.dispatchEvent(new Event("change", { bubbles: true })); })()`); return (await kept(page))?.p; };
  await tap(page, ".hop button:last-child"); const next = (await kept(page)).p; assert.ok(next > 5_000_000 && next < 6_650_000); assert.match(await h1(page), LESS[lang]);
  await tap(page, ".hop button:last-child"); assert.ok((await kept(page)).p > next); await tap(page, ".hop button:first-child"); assert.equal((await kept(page)).p, next);
  for (const [text, pay] of [["6,655,000", 6_655_000], ["６６５５０００", 6_655_000], ["500万", 5_000_000], ["1", 2_000_000], ["99999999", 20_000_000]] as const) assert.equal(await typed(text), pay, text);
  await typed("<b>x</b>"); assert.match(await h1(page), /\d/); assert.equal((await kept(page)).p, 20_000_000);
});
using("entries are kept, survive the toggle and the next visit, and Reset clears them", async (page, lang, path) => {
  const start = await h1(page); assert.equal(await kept(page), null, "opening keeps nothing");
  await tap(page, '[data-choice="a"] button[data-value="1"]'); await tap(page, '[data-choice="d"] button[data-value="1"]'); await tap(page, '.edge[data-p="8500000"]'); const mine = await h1(page), had = await kept(page); assert.notEqual(mine, start); assert.deepEqual([had.p, had.a, had.d].map(Number), [8_500_000, 1, 1]);
  await turn(page, other(lang)); assert.deepEqual(await kept(page), had); await turn(page, lang); assert.equal(await h1(page), mine); await fresh(page, path); assert.equal(await h1(page), mine, "on the next visit");
  await tap(page, ".t-reset"); assert.equal(await h1(page), start); assert.equal(await kept(page), null); await fresh(page, path); assert.equal(await h1(page), start, "after Reset");
});
using("somebody's link shows their entries and leaves one's own alone; nonsense opens the tool all the same", async (page, lang, path) => {
  await tap(page, '.edge[data-p="6650000"]'); const mine = await h1(page), had = await kept(page);
  await fresh(page, `${path}#p=12000000&a=1&d=1&u=y`); assert.ok((await h1(page)).includes(yen(8_621_000, lang)), await h1(page)); assert.deepEqual(await kept(page), had); await fresh(page, path); assert.equal(await h1(page), mine);
  for (const bad of ["p=NaN&a=x", "p=-1", "p=1e99&d=7", "%3Cimg%20src=x%3E"]) { await fresh(page, `${path}#${bad}`); assert.match(await h1(page), /\d/, bad); }
  for (const bad of ['"x"', "{", '{"p":{},"a":"<img src=x>"}', "[1]"]) { await page.evaluate(`localStorage.setItem("${KEY}", ${JSON.stringify(bad)})`); await fresh(page, path); assert.match(await h1(page), /\d/, bad); }
  assert.equal(await page.evaluate(`document.querySelectorAll("#main img").length`), 0);
});
