// Some facts rest on pages that refuse our reader (src/lib/unread.ts). Each can be switched to "left out": then the
// site is built anew here, in a folder of its own, and may say it nowhere, whatever a visitor opens.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { UNREAD } from "../../src/lib/unread.ts";
import { figures, textOf, unescapeHtml } from "../dist/dist.ts";
import { launch, serve, type Browser } from "./browser.ts";

const SAYS: Record<string, RegExp> = { "us-food-tax": /before (?:any )?sales tax|売上税を含まない/i, "us-fuel-tax": /taxes on fuel|燃料への税/i, "petrol-subsidy": /subsid|補助金/i, "energy-discount": /discount|値引き/i };
const copy = mkdtempSync(join(tmpdir(), "left-out-")), DIST = join(copy, "out");
let browser: Browser, site: Awaited<ReturnType<typeof serve>>;
before(async () => {
  for (const name of ["src", "public", "pipeline", "scripts", "data", "astro.config.mjs", "package.json", "tsconfig.json"]) cpSync(name, join(copy, name), { recursive: true });
  symlinkSync(resolve("node_modules"), join(copy, "node_modules"));
  const file = join(copy, "src/lib/unread.ts"), text = readFileSync(file, "utf8"), changed = text.replaceAll(/state: "(?:unread|read|read by a session)",/g, 'state: "left out",'); assert.equal(changed.match(/state: "left out",/g)?.length, UNREAD.length); writeFileSync(file, changed);
  execFileSync(process.execPath, [resolve("node_modules/astro/bin/astro.mjs"), "build", "--outDir", DIST], { cwd: copy, env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" }, stdio: "pipe" });
  site = await serve(DIST, "public/_headers"); browser = await launch();
});
after(async () => { await browser?.close(); site?.close(); rmSync(copy, { recursive: true, force: true }); });
const silent = (at: string, text: string) => { for (const [id, says] of Object.entries(SAYS)) { const found = says.exec(text); assert.equal(found, null, `${at} still tells ${id}: …${text.slice(Math.max(0, (found?.index ?? 0) - 60), (found?.index ?? 0) + 60)}…`); } };

test("every fact has words to look for", () => assert.deepEqual(Object.keys(SAYS).sort(), UNREAD.map(({ id }) => id).sort()));
test("no built page tells it, in its text, its head or a name for a screen reader", () => {
  const pages = readdirSync(DIST, { recursive: true, encoding: "utf8" }).filter((path) => path.endsWith(".html")); assert.ok(pages.length > 100);
  for (const path of pages) { const html = readFileSync(join(DIST, path), "utf8"); silent(path, textOf(html)); silent(path, [...html.matchAll(/\s(?:content|aria-label|title|alt)="([^"]*)"/g)].map(([, words]) => unescapeHtml(words!)).join(" | ")); }
});
for (const lang of ["en", "ja"]) test(`/${lang}/: nor does a script, whatever one chooses`, { timeout: 60_000 }, async () => {
  const all = [...figures().things.map(({ id }) => id), "yen"], page = await browser.open(`${site.origin}/${lang}/`, { width: 1280, height: 800, calm: true }), said = () => page.evaluate("document.body.innerText + [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).join(' ')");
  try {
    for (const back of ["1", "12", "2019"]) { await page.evaluate(`document.querySelector('.seg button[data-b="${back}"]').click()`); silent(`This month, ${back}`, await said()); }
    for (let i = 0; i < all.length; i += 3) for (const m of ["chg", "yen"]) {
      await page.go(`${site.origin}/${lang}/prices/?i=${all.slice(i, i + 3).join(",")}&m=${m}&us=1`); silent(`Prices, ${all.slice(i, i + 3)}`, await said());
      await page.evaluate(`document.querySelector(".plot").focus()`); for (let k = 0; k < 6; k++) { await page.press("ArrowLeft"); silent("Prices, another month", await said()); } // the months in which discounts began and ended
      await page.evaluate(`document.querySelector(".i, [data-info]").click()`); silent(`Prices, the notes on ${all.slice(i, i + 3)}`, await said());
    }
    for (const place of ["tools/inflation/", "tools/savings/", "tools/invest/", "tools/loan/", "reports/", "about/"]) { await page.go(`${site.origin}/${lang}/${place}`); await page.evaluate(`document.querySelector(".i, [data-info]")?.click()`); silent(place, await said()); }
  } finally { await page.close(); }
});
