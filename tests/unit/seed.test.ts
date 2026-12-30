// The seeds (plan 1, task T3c; plan 3, task P1): the months of 2019-01 to 2020-11, which exist only as .xls files.
// pipeline/seed/README.md says how the files were made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SeedFile } from "../../pipeline/contract.ts";
import { mean2019 } from "../../pipeline/derive.ts";
import { toText } from "../../pipeline/json.ts";
import { SERIES } from "../../pipeline/series-list.ts";
import { validateSeed } from "../../pipeline/validate.ts";

// `mean` of 2019 and `last` (2020-11) were read in the trial before, by other code. `next` is the city table's 2020-12, the first
// month the daily job reads by itself: a wrong area or item would show as a step between the two.
const SEEDS = [
  { id: "jp.rps.tokyo.eggs", item: "1341", mean: 222.67, last: 225, next: 222 },
  { id: "jp.rps.tokyo.milk", item: "1303", mean: 214.42, last: 216, next: 216 },
  { id: "jp.rps.tokyo.bread", item: "1021", mean: 435.67, last: 436, next: 436 },
  { id: "jp.rps.tokyo.petrol", item: "7301", mean: 144.17, last: 131, next: 134 },
];
const read = (id: string) => readFileSync(new URL(`../../data/seed/${id}.json`, import.meta.url), "utf8");

for (const { id, item, mean, last, next } of SEEDS) {
  const seed = (): SeedFile => JSON.parse(read(id));

  test(`${id}: 23 months, in order, none missing`, () => {
    const months = Array.from({ length: 23 }, (_, i) => `${2019 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
    assert.deepEqual(seed().points.map(([month]) => month), months);
  });
  test(`${id}: the 2019 mean is ${mean}`, () => assert.equal(Math.round(mean2019(seed().points) * 100) / 100, mean));
  test(`${id}: joins the city table without a step`, () => {
    assert.deepEqual(seed().points.at(-1), ["2020-11", last]);
    assert.ok(Math.abs(next / last - 1) < 0.03);
  });
  test(`${id}: every month names its own file`, () => {
    const { files, points } = seed();
    assert.deepEqual(files.map((f) => f.month), points.map(([month]) => month));
    for (const f of files) {
      assert.match(f.url, /^https:\/\/www\.e-stat\.go\.jp\/stat-search\/file-download\?statInfId=\d+&fileKind=0$/);
      assert.match(f.sha256, /^[0-9a-f]{64}$/);
    }
    assert.equal(new Set(files.map((f) => f.url)).size, 23);
    assert.equal(new Set(files.map((f) => f.sha256)).size, 23);
  });
  test(`${id}: checked against the second table`, () => assert.match(seed().checked_against, /23 of 23/));
  test(`${id}: the validator has nothing to say, once the series is on our list`, () =>
    assert.deepEqual(validateSeed(seed()), SERIES.some((s) => s.id === id) ? [] : ["id: is not on our list of series"]));
  test(`${id}: names the survey, table, item and area, as our list does`, () => {
    assert.equal(seed().id, id);
    assert.equal(seed().source_id, `00200571 / city table / item ${item} / area 13100`);
    const row = SERIES.find((s) => s.id === id); // the list gets the newer items after their seeds
    if (row) assert.equal(row.source_id, seed().source_id);
  });
  test(`${id}: the text has the form of every other data file`, () => assert.equal(read(id), toText(seed())));
}

test("milk and bread stand in one workbook, petrol in another", () => {
  const urls = (id: string) => (JSON.parse(read(id)) as SeedFile).files.map((f) => f.url);
  assert.deepEqual(urls("jp.rps.tokyo.bread"), urls("jp.rps.tokyo.eggs"));
  assert.deepEqual(urls("jp.rps.tokyo.milk"), urls("jp.rps.tokyo.eggs"));
  for (const url of urls("jp.rps.tokyo.petrol")) assert.ok(!urls("jp.rps.tokyo.eggs").includes(url));
});

// The 17 later things: 2019-01 to 2025-11 from Table 2, seven issues of thirteen months each. `city` is the city table's
// figure for 2026-11, the first month the daily job read by itself; both tables must show the same price for it.
const LATER = { rice: ["1002", 3421], spaghetti: ["1042", 690], flour: ["1071", 381], butter: ["1321", 618], cheese: ["1331", 263], sugar: ["1632", 286], chicken: ["1221", 167], beef: ["1203", 423], bacon: ["1271", 285], coffee: ["1922", 331], chips: ["1783", 214], beer: ["2021", 1098], bananas: ["1581", 364], potatoes: ["1412", 476], tomatoes: ["1436", 1063], electricity: ["3511", 15775], gas: ["3605", 6840] } as const;
for (const [name, [item, city]] of Object.entries(LATER)) test(`${name}: 83 months from seven issues of Table 2`, () => {
  const text = read(`jp.rps.tokyo.${name}`), seed: SeedFile = JSON.parse(text);
  assert.deepEqual(validateSeed(seed), []);
  assert.deepEqual([seed.points.length, seed.points[0]![0], seed.points.at(-1)![0]], [83, "2019-01", "2025-11"]);
  assert.equal(seed.source_id, `00200571 / city table / item ${item} / area 13100`);
  assert.equal(new Set(seed.files.map(({ url }) => url)).size, 7);
  assert.match(seed.checked_against, new RegExp(`2026-11: ${city} in both`));
  assert.equal(text, toText(seed));
});
