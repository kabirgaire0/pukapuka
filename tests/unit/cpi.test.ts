// Japan's price index: thirteen columns of one file. No test here opens a connection.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CPI, CPI_SERIES } from "../../pipeline/cpi-list.ts";
import { GROUPS } from "../../pipeline/contract.ts";
import { fetchCpi, parseCpi } from "../../pipeline/sources/cpi.ts";

const file = readFileSync(new URL("../../fixtures/cpi/cpi-1970-2026.csv", import.meta.url));
const found = parseCpi(file, CPI_SERIES);
const at = (id: string, month: string) => found.get(CPI_SERIES.find((one) => one.id === id)!.code)!.find(([m]) => m === month)?.[1];
/** The file with one piece of its text changed. */
const text = file.toString("latin1");
const changed = (from: string | RegExp, to: string) => { const next = text.replace(from, to); assert.notEqual(next, text); return () => parseCpi(Buffer.from(next, "latin1"), CPI_SERIES); };

test("683 months for each of thirteen series, from 1970-01 to 2026-11, none missing", () => {
  assert.equal(found.size, 13);
  for (const points of found.values()) { assert.equal(points.length, 683); assert.equal(points[0]![0], "1970-01"); assert.equal(points.at(-1)![0], "2026-11"); }
});
test("figures read by hand from the file: all items, and housing without imputed rent", () => {
  assert.deepEqual([at("jp.cpi.all", "1970-01"), at("jp.cpi.all", "2026-11"), at("jp.cpi.food", "1970-01")], [27, 103.6, 22.4]);
  assert.deepEqual([at("jp.cpi.paid", "2026-11"), at("jp.cpi.housing-paid", "1970-01")], [104.2, 20.4]);
});
test("2025 is the base: each series averages 100 over it, but for rounding", () => {
  for (const [code, points] of found) { const year = points.filter(([m]) => m.startsWith("2025")).map(([, v]) => v!); assert.ok(Math.abs(year.reduce((a, b) => a + b) / 12 - 100) < 0.06, code); }
});
test("the ten groups in the contract's order, their weights a whole but for rounding", () => {
  assert.deepEqual(CPI.groups.map(({ group }) => group), [...GROUPS]);
  assert.equal(CPI.groups.reduce((sum, { weight }) => sum + weight, 0), 10_002);
});
test("a column with another name, another weight or no code is refused", () => {
  const latin = (words: string) => Buffer.from(words, "latin1").toString("latin1");
  assert.throws(changed(",0002,", ",9002,"), /0002/);
  assert.throws(changed(",2754,", ",2755,"), /0002.*weight/);
  // 食料 in Shift_JIS, made into 食品
  assert.throws(changed(latin("\x90\x48\x97\xbf"), latin("\x90\x48\x95\x69")), /0002.*name/);
});
test("a month left out, a figure that is none and a file cut short are refused", () => {
  assert.throws(changed(/197105,[^\r]*\r\n/, ""), /1971-05/);
  assert.throws(changed(/\r\n197105,[^,]*,/, "\r\n197105,-,"), /1971-05/);
  assert.throws(() => parseCpi(file.subarray(0, 9000), CPI_SERIES), /cut short/);
});
test("one request, for the one file", async () => {
  const asked: string[] = [];
  await fetchCpi(CPI_SERIES, async (url) => { asked.push(String(url)); return new Response(file); });
  assert.deepEqual(asked, ["https://www.e-stat.go.jp/stat-search/file-download?statInfId=000040482943&fileKind=1"]);
});
