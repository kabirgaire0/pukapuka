// The author's part of "How this was built": off until all four values are there, and its values need no new cut of the font.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkAuthor } from "../../scripts/check-release.ts";
import { charactersOf } from "../../share/cut-font.ts";
import { AUTHOR, isReady, type Author } from "../../src/about/author.ts";
import { HOW_BUILT, howBuilt, shown } from "../../src/about/how-built.ts";

const full: Author = { name: { en: "A. Person", ja: "某" }, contact: "https://example.com/a", job: { en: "any work", ja: "仕事" }, approved: "2027-01-02" };
const words = (on: boolean) => JSON.stringify([shown(howBuilt(on).en), shown(howBuilt(on).ja)]);
test("one missing value, a gap or a wrong date keeps the part off", () => {
  assert.equal(isReady(full), true);
  for (const bad of [{ name: { en: "", ja: "某" } }, { name: { en: "A", ja: " " } }, { name: { en: "[name]", ja: "某" } }, { contact: "" }, { contact: "[contact]" }, { job: { en: "x", ja: "" } }, { approved: "" }, { approved: "yes" }, { approved: "2027-13-01" }]) assert.equal(isReady({ ...full, ...bad }), false, JSON.stringify(bad));
});
test("the page follows author.ts, and the release waits for it", () => {
  assert.deepEqual(HOW_BUILT, howBuilt(isReady(AUTHOR)));
  assert.equal(checkAuthor(howBuilt(false)).length, 8); assert.deepEqual(checkAuthor(howBuilt(true)), []);
});
test("the stories name the author and the AI sessions only when the part is on", () => {
  assert.doesNotMatch(words(false), /the author|作者|AI session|AIセッション|AIのセッション|\{name\}/); assert.match(words(false), /somebody looked/); assert.match(words(false), /見た人から/);
  assert.doesNotMatch(words(true), /somebody|見た人から/); assert.match(words(true), /the author looked/); assert.match(words(true), /作者が見て/);
});
test("the font is cut without the author's values, and with everything else", () => {
  const dir = mkdtempSync(join(tmpdir(), "own-"));
  try {
    mkdirSync(join(dir, "about")); writeFileSync(join(dir, "about/author.ts"), 'ja: "鬱"'); writeFileSync(join(dir, "a.html"), '<p><span class="own">鬱</span>です。<a class="own" href="https://example.com">籠</a></p>');
    assert.deepEqual(charactersOf([dir]), [..."です。"].sort());
    writeFileSync(join(dir, "b.html"), "<h2>鬱</h2>"); assert.ok(charactersOf([dir]).includes("鬱"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
