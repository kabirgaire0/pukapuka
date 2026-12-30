// One word in src/tools/list.ts switches the take-home tool off. Then the site must still build, link cleanly and say
// nothing of it; and once one of its rules has run out, the page itself must say so. Both are built here, in copies.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { brokenInside } from "../../scripts/check-links.ts";
import { SITE_ADDRESS } from "../../src/lib/site.ts";
import { RULES } from "../../src/tools/takehome-rules.ts";
import { textOf } from "../dist/dist.ts";

const folders: string[] = []; after(() => { for (const one of folders) rmSync(one, { recursive: true, force: true }); });
/** The site built from a copy in which one file was changed. */
function built(path: string, change: (text: string) => string): string {
  const app = mkdtempSync(join(tmpdir(), "switch-")); folders.push(app);
  for (const name of ["src", "public", "pipeline", "scripts", "data", "astro.config.mjs", "package.json", "tsconfig.json"]) cpSync(name, join(app, name), { recursive: true });
  symlinkSync(resolve("node_modules"), join(app, "node_modules")); const file = join(app, path), text = readFileSync(file, "utf8"), changed = change(text); assert.notEqual(changed, text, `${path}: nothing to change`); writeFileSync(file, changed);
  execFileSync(process.execPath, [resolve("node_modules/astro/bin/astro.mjs"), "build"], { cwd: app, env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" }, stdio: "pipe" }); return join(app, "dist");
}
const listed = /"takehome"/.test(readFileSync("src/tools/list.ts", "utf8")), skip = listed ? false : "the tool is switched off already";

test("switched off, it leaves no page, no card, no tab, no word and no broken link", { skip }, () => {
  const dist = built("src/tools/list.ts", (text) => text.replace(/,\s*"takehome"|"takehome",\s*/, "")), pages = readdirSync(dist, { recursive: true, encoding: "utf8" }).filter((path) => path.endsWith(".html"));
  for (const lang of ["en", "ja"]) { assert.equal(existsSync(join(dist, lang, "tools/takehome")), false); assert.ok(existsSync(join(dist, lang, "tools/loan/index.html"))); }
  for (const path of pages) { const html = readFileSync(join(dist, path), "utf8"); assert.doesNotMatch(html, /takehome/i, path); assert.doesNotMatch(textOf(html), /take-home|what is left of my pay|\bmy pay\b|手取り/i, path); }
  assert.deepEqual(brokenInside(dist, SITE_ADDRESS), []);
});

test("once a rule has run out, the page says so in its first lines, in both languages; until then it does not", { skip }, () => {
  const whom = (dist: string, lang: string) => textOf(/<[a-z]+\b[^>]*class="[^"]*\bt-whom\b[^"]*"[^>]*>([\s\S]*?)<\/[a-z]+>/.exec(readFileSync(join(dist, lang, "tools/takehome/index.html"), "utf8"))?.[1] ?? ""), day = (ahead: number) => new Date(Date.now() + 9 * 3_600_000 + ahead * 86_400_000).toISOString().slice(0, 10);
  for (const [ahead, out] of [[-1, true], [0, false]] as const) {
    const dist = built("src/tools/takehome-rules.ts", (text) => text.replaceAll(`"${RULES[0]!.until}"`, `"${day(ahead)}"`));
    assert.equal(/Still by the rules of 2026/.test(whom(dist, "en")), out, `en, ${ahead}: ${whom(dist, "en")}`); assert.equal(/2026年の(?:ルール|決まり)のまま|古い/.test(whom(dist, "ja")), out, `ja, ${ahead}: ${whom(dist, "ja")}`);
  }
});
