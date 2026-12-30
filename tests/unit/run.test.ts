// Task T4: the run. The first eleven tests are the plan's, unchanged; the helpers above them
// and the tests after them are not. The sources are plain functions: nothing here opens a connection.
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import type { Month, Point, SeriesDef } from "../../pipeline/contract.ts";
import { monthAfter, valueAt } from "../../pipeline/derive.ts";
import { CPI_SERIES } from "../../pipeline/cpi-list.ts";
import { NoAnswer } from "../../pipeline/http.ts";
import { toText } from "../../pipeline/json.ts";
import { announce, run as runAll, warningLine, type Sources } from "../../pipeline/run.ts";
import { SERIES } from "../../pipeline/series-list.ts";
import { THINGS } from "../../pipeline/thing-list.ts";
import { validateBuild, validateRegistry, validateSeries, validateThing } from "../../pipeline/validate.ts";

const now = new Date("2026-12-30T01:00:00Z");
const later = new Date("2026-12-31T01:00:00Z");
const iso = (time: Date) => time.toISOString().replace(".000Z", "Z");
const month = (i: number): Month => `${2019 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;

// 2019-01 to 2026-11. As in the real series, the US has no figure for 2025-10. The values are made up,
// with no step over the limits in SERIES: the US falls from 7 to 2.4 dollars after 2024-03, so that a test may set 9.9 or 2.5.
const us: Point[] = Array.from({ length: 95 }, (_, i) => [month(i), month(i) === "2025-10" ? null : Number((i <= 62 ? 7 + (i % 10) / 100 : Math.max(2.4, 7 * 0.93 ** (i - 62))).toFixed(3))]);
const jp: Point[] = Array.from({ length: 95 }, (_, i) => [month(i), 230 + i]);
const withValue = (points: Point[], m: Month, value: number | null): Point[] => points.map((p): Point => (p[0] === m ? [m, value] : p));

/** Most tests are about the two prices: `bls` is then asked for eggs alone. */
type Asked = {
  bls(seriesId: string, fromYear: number, toYear: number): Promise<Point[]>;
  tokyo: Sources["tokyo"];
  usdJpy?: (from: Month) => Promise<Point[]>;
  cpi?: Sources["cpi"];
  others?: Record<string, Point[]>;
};
/** The other items and the rate, made up: flat, and within the limits of each. */
const flat = (value: number): Point[] => Array.from({ length: 95 }, (_, i) => [month(i), value]);
const OTHERS: Record<string, Point[]> = {
  ...Object.fromEntries(SERIES.flatMap(({ fetch, range: [low, high], first, decimals }): [string, Point[]][] => {
    const points = flat(Number(((low + high) / 2).toFixed(decimals))).filter(([m]) => m >= (first ?? ""));
    return fetch.via === "bls" ? [[fetch.seriesId, points]] : fetch.via === "estat-rps" ? [[fetch.itemCode, points]] : fetch.via === "boj" ? [[fetch.code, points]] : [];
  })),
  APU0000709112: flat(3.5), APU0000702111: flat(1.5), APU000074714: flat(3.1), "1303": flat(230), "1021": flat(480), "7301": flat(160), FXERM07: flat(130),
};
const run = (folder: string, s: Asked, time: Date) => {
  // A test set long after 2026 is not about these: they then go on to the month before.
  const age = (time.getUTCFullYear() - 2019) * 12 + time.getUTCMonth();
  const other = (id: string): Point[] => {
    const points = (s.others ?? OTHERS)[id] ?? assert.fail(`${id} was not expected`);
    return s.others || age <= 97 ? points : Array.from({ length: age }, (_, i): Point => [month(i), points[0]![1]]).filter(([m]) => m >= points[0]![0]);
  };
  return runAll(folder, {
    bls: async (ids, from, to) => {
      const found = new Map<string, Point[]>();
      for (const id of ids) found.set(id, id === "APU0000708111" ? await s.bls(id, from, to) : other(id));
      return found;
    },
    tokyo: async (code, from, to) => (code === "1341" ? s.tokyo(code, from, to) : other(code).filter(([m]) => m >= from && m <= to)),
    boj: async (code, from) => (code === "FXERM07" && s.usdJpy ? s.usdJpy(from) : other(code).filter(([m]) => m >= from)),
    cpi: s.cpi ?? (async () => index(age <= 97 ? 95 : age)),
  }, time);
};
/** The price index, made up: 100 in every month since 1970, `age` months from 2019 on. */
const index = (age: number) => new Map(CPI_SERIES.map(({ code }) => [code, Array.from({ length: 49 * 12 + age }, (_, i): Point => [`${1970 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, 100])]));
const sources = (usPoints: Point[], jpPoints: Point[]): Asked => ({ bls: async () => usPoints, tokyo: async () => jpPoints });

type Loose = { contract: 1; series: any[]; points: any[]; [key: string]: any };
const textOf = (folder: string, name: string): string => readFileSync(join(folder, name), "utf8");
const read = (folder: string, name: string): Loose => JSON.parse(textOf(folder, name));
const put = (folder: string, name: string, text: string) => { mkdirSync(dirname(join(folder, name)), { recursive: true }); writeFileSync(join(folder, name), text); };
/** Every file a run may write, with its text. The seed is not one of them (tested below). */
const snapshot = (folder: string): Record<string, string> =>
  Object.fromEntries(readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
    .filter((name) => !name.startsWith("seed/"))
    .sort()
    .map((name) => [name, textOf(folder, name)]));

const SEED = "seed/jp.rps.tokyo.eggs.json";
/** The months before 2020-12, in the shape of a seed. The addresses and digests name no real file. */
const seed = (points: Point[]) => ({
  contract: 1, id: "jp.rps.tokyo.eggs", source_id: "00200571 / city table / item 1341 / area 13100", points,
  files: points.map(([m]) => ({ month: m, url: "https://www.e-stat.go.jp/stat-search/file-download?statInfId=000000000000&fileKind=0", listed: "2021-01-22", sha256: "0".repeat(64) })),
  read_with: "a test", read_at: "2026-12-30T00:00:00Z", checked_against: "a test",
});

let dir = "";
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "run-")); put(dir, SEED, JSON.stringify(seed(jp.filter(([m]) => m < "2020-12")))); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); for (const [i, def] of SERIES.entries()) def.known = lists[i]!; });
const lists = SERIES.map((def) => def.known);
/** Puts months on a series' list as a person would, for one test. */
const know = (id: string, ...known: [Month, "withdrawn" | "jump"][]) => {
  const def: SeriesDef = SERIES.find((one) => one.id === id)!;
  def.known = known.map(([m, reason]) => ({ month: m, reason, note: "a test" }));
};

test("a first run writes one file for each series and thing, and five more", async () => {
  const r = await run(dir, sources(us, jp), now);
  assert.deepEqual(r.wrote.toSorted(), ["build.json", "corrections.json", "cpi.json", "registry.json", "spending.json", ...THINGS.map(({ id }) => `things/${id}.json`), ...SERIES.map(({ id }) => `series/${id}.json`)].sort());
});
test("a second run with the same answers writes nothing", async () => { await run(dir, sources(us, jp), now); const before = snapshot(dir); const r = await run(dir, sources(us, jp), later); assert.deepEqual(r.wrote, []); assert.deepEqual(snapshot(dir), before); });
test("a new month changes only its series", async () => { await run(dir, sources(us, jp), now); const r = await run(dir, sources([...us, ["2026-12", 2.4]], jp), later); assert.deepEqual(r.changed, ["us.bls.ap.eggs"]); assert.equal(read(dir, "series/jp.rps.tokyo.eggs.json").fetched_at, iso(now)); assert.equal(read(dir, "series/us.bls.ap.eggs.json").fetched_at, iso(later)); });
test("a revised month is listed", async () => { await run(dir, sources(us, jp), now); const r = await run(dir, sources(withValue(us, "2024-03", 9.9), jp), later); assert.deepEqual(r.revised, [{ series: "us.bls.ap.eggs", month: "2024-03", from: valueAt(us, "2024-03"), to: 9.9 }]); });
test("a shorter answer loses nothing", async () => { await run(dir, sources(us, jp), now); const before = snapshot(dir); await assert.rejects(run(dir, sources(us.slice(0, -2), jp), later), /us\.bls\.ap\.eggs.*lost/); assert.deepEqual(snapshot(dir), before); });
test("one source failing writes nothing", async () => { await assert.rejects(run(dir, { bls: async () => { throw new Error("BLS refused"); }, tokyo: async () => jp }, now), /BLS refused/); assert.deepEqual(snapshot(dir), {}); });
test("each series keeps its own last month", async () => { await run(dir, sources(us, [...jp, ["2026-12", 330]]), now); const rows = read(dir, "registry.json").series; assert.equal(rows.find((s) => s.id === "jp.rps.tokyo.eggs").last_period, "2026-12"); assert.equal(rows.find((s) => s.id === "us.bls.ap.eggs").last_period, "2026-11"); });
test("a first run starts from the seed", async () => { const asked: string[] = []; await run(dir, { bls: async () => us, tokyo: async (_code, from) => { asked.push(from); return jp.filter(([m]) => m >= from); } }, now); assert.deepEqual(asked, ["2020-12"]); assert.equal(read(dir, "series/jp.rps.tokyo.eggs.json").points.length, jp.length); });
test("a seeded month never changes", async () => { await assert.rejects(run(dir, sources(us, withValue(jp, "2019-06", 999)), now), /2019-06.*seed/); });
test("one point to a line", () => assert.match(toText({ points: [["2026-11", 2.301, "p"]] }), /\n\s+\["2026-11", 2\.301, "p"\]\n/));
test("the written files pass their validators", async () => { await run(dir, sources(us, jp), now); assert.deepEqual(validateRegistry(read(dir, "registry.json")), []); assert.deepEqual(validateBuild(read(dir, "build.json")), []); });

// --- what is asked of the sources ------------------------------------------------

test("each source is asked for our identifiers, from 2019 or the seed to this month, and later from the newest stored month", async () => {
  const asked: unknown[][] = [];
  const asking: Asked = {
    bls: async (...what) => { asked.push(what); return us; },
    tokyo: async (...what) => { asked.push(what); return jp.filter(([m]) => m >= what[1]); },
  };
  await run(dir, asking, now);
  const r = await run(dir, asking, later);
  assert.deepEqual(asked, [["APU0000708111", 2019, 2026], ["1341", "2020-12", "2026-12"], ["APU0000708111", 2019, 2026], ["1341", "2026-11", "2026-12"]]);
  assert.deepEqual(r.wrote, []);
});
test("without a seed Japan is asked for the whole history", async () => {
  rmSync(join(dir, SEED));
  const asked: Month[] = [];
  await run(dir, { bls: async () => us, tokyo: async (_code, from) => { asked.push(from); return jp; } }, now);
  assert.deepEqual(asked, ["2019-01"]);
});

test("in a new year the US is asked for that year too, and Japan up to its month", async () => {
  await run(dir, sources(us, jp), now);
  const asked: unknown[][] = [];
  await run(dir, { bls: async (...what) => { asked.push(what); return us; }, tokyo: async (...what) => { asked.push(what); return jp.filter(([m]) => m >= what[1]); } }, new Date("2027-01-05T01:00:00Z"));
  assert.deepEqual(asked, [["APU0000708111", 2019, 2027], ["1341", "2026-11", "2027-01"]]);
});
// The next three are the plan's (task T4b), unchanged.
test("a new Japanese month has the last twelve read again, and never a seeded one", async () => {
  await run(dir, sources(us, jp), now);
  const asked: [string, string][] = [], more: Point[] = [...jp, ["2026-12", 330]];
  await run(dir, { bls: async () => us, tokyo: async (_code, from, to) => { asked.push([from, to]); return more.filter(([m]) => m >= from && m <= to); } }, later);
  assert.deepEqual(asked, [["2026-11", "2026-12"], ["2025-12", "2026-12"]]);
  assert.equal(read(dir, "series/jp.rps.tokyo.eggs.json").points.length, 96);
});
test("a seed that ends last month: a new month asks for nothing older than it", async () => {
  put(dir, SEED, JSON.stringify(seed(jp.filter(([m]) => m < "2026-11"))));
  await run(dir, sources(us, jp.filter(([m]) => m >= "2026-11")), now);
  const asked: Month[] = [], more: Point[] = [...jp, ["2026-12", 330]];
  await run(dir, { bls: async () => us, tokyo: async (_code, from) => { asked.push(from); return more.filter(([m]) => m >= from); } }, later);
  assert.deepEqual(asked, ["2026-11", "2026-11"]);
});
test("a rate's step is measured in points: from 0.02 to 0.1 is small, and to 0.5 is not", async () => {
  const rate = (last: number) => ({ ...OTHERS, DLDR121N: OTHERS.DLDR121N!.map(([m], i, all): Point => [m, i === all.length - 1 ? last : 0.02]) });
  await assert.rejects(run(dir, { ...sources(us, jp), others: rate(0.5) }, now), /jp\.boj\.deposit: 2026-11: 0\.5 is 0\.480 points from 0\.02 .*limit is 0\.2 points/);
  await run(dir, { ...sources(us, jp), others: rate(0.1) }, now);
});
test("the index, from 1970 on, and the things made from the series", async () => {
  await run(dir, sources(us, jp), now);
  assert.deepEqual(read(dir, "series/jp.cpi.all.json").points[0], ["1970-01", 100]);
  assert.equal(read(dir, "registry.json").series.find((s) => s.id === "jp.cpi.all").first_period, "1970-01");
  assert.deepEqual(read(dir, "things/eggs.json").JP.prices.at(-1), ["2026-11", 388.8]);
});
test("a correction to an older Japanese month is taken and listed", async () => { await run(dir, sources(us, jp), now); const more: Point[] = [...withValue(jp, "2026-08", 299), ["2026-12", 330]]; const r = await run(dir, { bls: async () => us, tokyo: async (_code, from, to) => more.filter(([m]) => m >= from && m <= to) }, later); assert.deepEqual(r.revised, [{ series: "jp.rps.tokyo.eggs", month: "2026-08", from: valueAt(jp, "2026-08"), to: 299 }]); });
test("without a new month only the newest stored one is asked for again", async () => { await run(dir, sources(us, jp), now); const asked: string[] = []; await run(dir, { bls: async () => us, tokyo: async (_code, from) => { asked.push(from); return jp.filter(([m]) => m >= from); } }, later); assert.deepEqual(asked, ["2026-11"]); });

// --- what is refused, with nothing written ---------------------------------------

test("an empty first answer is an error, not a series that ends with the seed", async () => {
  await assert.rejects(run(dir, sources(us, []), now), /jp\.rps\.tokyo\.eggs: 2020-12: /);
  assert.deepEqual(snapshot(dir), {});
});
test("a later answer without the newest stored month loses it", async () => {
  await run(dir, sources(us, jp), now);
  const before = snapshot(dir);
  await assert.rejects(run(dir, sources(us, []), later), /jp\.rps\.tokyo\.eggs: 2026-11: lost/);
  assert.deepEqual(snapshot(dir), before);
});
test("a stored month whose value turns into no value is lost", async () => {
  await run(dir, sources(us, jp), now);
  await assert.rejects(run(dir, sources(withValue(us, "2024-03", null), jp), later), /us\.bls\.ap\.eggs: 2024-03: lost/);
});
test("a value outside its range names the series and the month", async () => {
  await assert.rejects(run(dir, sources(withValue(us, "2020-05", 99), jp), now), /us\.bls\.ap\.eggs: 2020-05: 99 is outside the range/);
  assert.deepEqual(snapshot(dir), {});
});
test("the second source's error leaves the first one's answer unwritten", async () => {
  await assert.rejects(run(dir, { bls: async () => us, tokyo: async () => { throw new Error("no such page"); } }, now), /jp\.rps\.tokyo\.eggs: no such page/);
  assert.deepEqual(snapshot(dir), {});
});
test("a month given twice in an answer is an error", async () => {
  await assert.rejects(run(dir, sources([...us.slice(0, 30), ["2021-06", 9], ...us.slice(30)], jp), now), /us\.bls\.ap\.eggs: 2021-06: out of order or repeated/);
});
test("a figure for a month that has not come yet is an error", async () => {
  await assert.rejects(run(dir, sources(us, [...jp, ["2026-12", 330], ["2027-01", 331]]), now), /jp\.rps\.tokyo\.eggs: 2027-01: .*not come/);
});
test("a file over 100,000 bytes is an error", async () => {
  const long = (start: Point[], value: number): Point[] => Array.from({ length: 6000 }, (_, i) => start[i] ?? [month(i), value]);
  await assert.rejects(run(dir, { ...sources(long(us, 2.4), long(jp, 324)) }, new Date("2519-01-01T00:00:00Z")), /things\/eggs\.json: .*100,000 bytes/);
  assert.deepEqual(snapshot(dir), {});
});
for (const [what, text, says] of [["not JSON", "<html>", "is not JSON"], ["no points", '{"source_id": "APU0000708111", "fetched_at": "2026-12-30T01:00:00Z"}', "holds no points"], ["no time", '{"source_id": "APU0000708111", "points": []}', "holds no points or no time"]] as const) {
  test(`a stored series that holds ${what} stops the run`, async () => {
    put(dir, "series/us.bls.ap.eggs.json", text);
    await assert.rejects(run(dir, sources(us, jp), now), new RegExp(`series/us\\.bls\\.ap\\.eggs\\.json: ${says}`));
  });
}
test("a malformed seed stops the run", async () => {
  put(dir, SEED, JSON.stringify({ ...seed(jp.slice(0, 23)), files: [] }));
  await assert.rejects(run(dir, sources(us, jp), now), /seed\/jp\.rps\.tokyo\.eggs\.json: files: /);
});
test("a seed of another series stops the run", async () => {
  put(dir, SEED, JSON.stringify({ ...seed([["2019-01", 2]]), id: "us.bls.ap.eggs", source_id: "APU0000708111" }));
  await assert.rejects(run(dir, sources(us, jp), now), /seed\/jp\.rps\.tokyo\.eggs\.json: id: /);
});

test("a source that goes quiet for more than three months is an error", async () => {
  await run(dir, sources(us, jp), now);
  const before = snapshot(dir);
  const ahead: Point[] = [...us, ["2026-12", 2.4], ["2027-01", 2.4]];
  assert.deepEqual((await run(dir, sources(us, jp), new Date("2027-02-28T01:00:00Z"))).wrote, []);
  await assert.rejects(run(dir, sources(ahead, jp), new Date("2027-03-01T01:00:00Z")), /jp\.rps\.tokyo\.eggs: 2026-11: .*three months/);
  assert.deepEqual(snapshot(dir), before);
});
test("a first answer that ends years ago is an error", async () => {
  await assert.rejects(run(dir, sources(us.filter(([m]) => m <= "2021-12"), jp), now), /us\.bls\.ap\.eggs: 2021-12: .*three months/);
  assert.deepEqual(snapshot(dir), {});
});
test("a step larger than the series allows stops the run and names the month, up or down", async () => {
  await run(dir, sources(us, jp), now);
  const before = snapshot(dir);
  await assert.rejects(run(dir, sources([...us, ["2026-12", 9.204]], jp), later), /us\.bls\.ap\.eggs: 2026-12: 9\.204 .*limit is 50%/);
  for (const other of [262, 566]) await assert.rejects(run(dir, sources(us, [...jp, ["2026-12", other]]), later), new RegExp(`jp\\.rps\\.tokyo\\.eggs: 2026-12: ${other} .*limit is 15%`));
  assert.deepEqual(snapshot(dir), before);
});
test("a step is measured from the last value, across a month without one", async () => {
  await assert.rejects(run(dir, sources(withValue(us, "2025-11", 9), jp), now), /us\.bls\.ap\.eggs: 2025-11: 9 .*2025-09/);
});
test("one run may change three stored months of a series and not four", async () => {
  await run(dir, sources(us, jp), now);
  const change = (count: number): Point[] => us.map((p, i): Point => (i < count ? [p[0], 7.5] : p));
  await assert.rejects(run(dir, sources(change(4), jp), later), /us\.bls\.ap\.eggs: 4 stored months .*limit is 3/);
  assert.equal((await run(dir, sources(change(3), jp), later)).revised.length, 3);
});
test("another unit for the whole series stops the run", async () => {
  await run(dir, sources(us, jp), now);
  await assert.rejects(run(dir, sources(us.map(([m, v]): Point => [m, v === null ? null : Number((v * 1.5).toFixed(3))]), jp), later), /us\.bls\.ap\.eggs: 94 stored months/);
});
test("the real series pass the limits", async () => {
  const real = (id: string): Point[] => JSON.parse(readFileSync(`data/series/${id}.json`, "utf8")).points;
  const [usReal, jpReal] = [real("us.bls.ap.eggs"), real("jp.rps.tokyo.eggs")];
  for (const { id } of THINGS) put(dir, `seed/jp.rps.tokyo.${id}.json`, readFileSync(`data/seed/jp.rps.tokyo.${id}.json`, "utf8"));
  const others = Object.fromEntries(SERIES.flatMap(({ id, fetch }) => (fetch.via === "bls" ? [[fetch.seriesId, real(id)]] : fetch.via === "estat-rps" ? [[fetch.itemCode, real(id)]] : fetch.via === "boj" ? [[fetch.code, real(id)]] : [])));
  const newest = [usReal, jpReal].map((points) => points.at(-1)![0]).sort().at(-1)!;
  const index = { cpi: async () => new Map(CPI_SERIES.map(({ id, code }) => [code, real(id)])) };
  assert.equal((await run(dir, { ...sources(usReal, jpReal), ...index, others }, new Date(`${monthAfter(newest)}-28T00:00:00Z`))).changed.length, SERIES.length);
});
test("a stored series made from another item stops the run and names both", async () => {
  await run(dir, sources(us, jp), now);
  put(dir, "series/jp.rps.tokyo.eggs.json", textOf(dir, "series/jp.rps.tokyo.eggs.json").replace("item 1341", "item 1342"));
  await assert.rejects(run(dir, sources(us, jp), later), /series\/jp\.rps\.tokyo\.eggs\.json: source_id: .*item 1342.*item 1341/);
});

// --- one request for all US series, one for the rate ------------------------------

test("all US series are asked for in one request, and the rate in one, from 2019 each time", async () => {
  const asked: unknown[] = [];
  const all = { ...OTHERS, APU0000708111: us };
  const direct: Sources = {
    bls: async (ids, from, to) => { asked.push([ids, from, to]); return new Map(ids.map((id) => [id, all[id as keyof typeof all]!])); },
    tokyo: async (code, from) => (code === "1341" ? jp : OTHERS[code]!).filter(([m]) => m >= from),
    boj: async (code, from) => { if (code === "FXERM07") asked.push(from); return OTHERS[code]!; },
    cpi: async () => index(95),
  };
  const once = [[SERIES.flatMap(({ fetch }) => (fetch.via === "bls" ? [fetch.seriesId] : [])), 2019, 2026], "2019-01"];
  await runAll(dir, direct, now);
  assert.deepEqual(asked, once);
  assert.deepEqual((await runAll(dir, direct, later)).wrote, []);
  assert.deepEqual(asked, [...once, ...once]);
  await assert.rejects(runAll(dir, { ...direct, bls: async () => new Map([["APU0000708111", us]]) }, later), /us\.bls\.ap\.milk: .*APU0000709112/);
});
test("the rate stops the run like any other series, and is named", async () => {
  await run(dir, sources(us, jp), now);
  await assert.rejects(run(dir, { ...sources(us, jp), usdJpy: async () => withValue(flat(130), "2026-11", 200) }, later), /jp\.boj\.usdjpy: 2026-11: 200 .*limit/);
  await assert.rejects(run(dir, { ...sources(us, jp), usdJpy: async () => { throw new Error("the Bank of Japan refused"); } }, later), /jp\.boj\.usdjpy: the Bank of Japan refused/);
});

// --- the months a person has looked at --------------------------------------------

const US = "us.bls.ap.eggs", JP = "jp.rps.tokyo.eggs";
const without = (points: Point[], ...months: Month[]): Point[] => points.filter(([m]) => !months.includes(m));
test("a withdrawn figure gives way to no value, whether the answer says null or leaves the month out", async () => {
  await run(dir, sources(us, jp), now);
  const before = snapshot(dir);
  know(US, ["2026-09", "withdrawn"]);
  for (const answer of [withValue(us, "2026-09", null), without(us, "2026-09")]) {
    for (const [name, text] of Object.entries(before)) put(dir, name, text);
    const r = await run(dir, sources(answer, jp), later);
    assert.deepEqual([r.revised, r.stale], [[{ series: US, month: "2026-09", from: valueAt(us, "2026-09"), to: null }], []]);
    assert.deepEqual(read(dir, `series/${US}.json`).points, withValue(us, "2026-09", null));
    assert.deepEqual((await run(dir, sources(answer, jp), later)).wrote, []);
  }
});
test("when the newest figure is withdrawn the series ends a month earlier, and the next run is quiet", async () => {
  await run(dir, sources(us, jp), now);
  know(US, ["2026-11", "withdrawn"]);
  know(JP, ["2026-11", "withdrawn"]);
  const less: Asked = { bls: async () => without(us, "2026-11"), tokyo: async (_code, from) => without(jp, "2026-11").filter(([m]) => m >= from) };
  await run(dir, less, later);
  for (const id of [US, JP]) assert.equal(read(dir, `series/${id}.json`).period.last, "2026-10", id);
  assert.deepEqual((await run(dir, less, later)).wrote, []);
});
test("only the listed month may be lost", async () => {
  await run(dir, sources(us, jp), now);
  know(US, ["2026-09", "withdrawn"], ["2026-08", "jump"]);
  for (const month of ["2026-08", "2026-10"]) await assert.rejects(run(dir, sources(withValue(us, month, null), jp), later), new RegExp(`us\\.bls\\.ap\\.eggs: ${month}: lost`));
});
test("withdrawn months do not count as changed ones", async () => {
  await run(dir, sources(us, jp), now);
  const months = ["2026-05", "2026-06", "2026-07", "2026-08"];
  know(US, ...months.map((m): [Month, "withdrawn"] => [m, "withdrawn"]));
  assert.equal((await run(dir, sources(without(us, ...months), jp), later)).revised.length, 4);
});
test("listed months that change to another value count like any other", async () => {
  await run(dir, sources(us, jp), now);
  know(US, ["2019-01", "withdrawn"], ["2019-02", "withdrawn"], ["2019-03", "withdrawn"], ["2019-04", "withdrawn"]);
  await assert.rejects(run(dir, sources(us.map((p, i): Point => (i < 4 ? [p[0], 7.5] : p)), jp), later), /4 stored months/);
});
test("a jump does not excuse a month that the answer leaves out", async () => {
  know(US, ["2026-09", "jump"]);
  await assert.rejects(run(dir, sources(without(us, "2026-09"), jp), now), /us\.bls\.ap\.eggs: 2026-09: missing/);
});
test("a withdrawn month that the run does not ask about keeps its figure", async () => {
  await run(dir, sources(us, jp), now);
  know(JP, ["2026-08", "withdrawn"]);
  const r = await run(dir, { bls: async () => us, tokyo: async (_code, from) => without(jp, "2026-08").filter(([m]) => m >= from) }, later);
  assert.deepEqual(r.wrote, []);
});
test("a seeded month never changes, listed or not", async () => {
  know(JP, ["2019-06", "withdrawn"]);
  await assert.rejects(run(dir, sources(us, withValue(jp, "2019-06", null)), now), /2019-06.*seed/);
});
test("a jump is excused for its own month only", async () => {
  await run(dir, sources(us, jp), now);
  know(US, ["2026-12", "jump"]);
  const up: Point[] = [...us, ["2026-12", 9.204]], january = new Date("2027-01-31T00:00:00Z");
  const r = await run(dir, sources(up, jp), later);
  assert.deepEqual([r.changed, r.stale], [[US], []]);
  await assert.rejects(run(dir, sources([...up, ["2027-01", 2.4]], jp), january), /us\.bls\.ap\.eggs: 2027-01: 2\.4 .*limit is 50%/);
  know(US, ["2026-12", "withdrawn"]);
  await assert.rejects(run(dir, sources(up, jp), later), /us\.bls\.ap\.eggs: 2026-12: 9\.204 .*limit is 50%/);
});
test("an entry that no longer applies is reported and stops nothing", async () => {
  know(US, ["2026-09", "withdrawn"], ["2026-10", "jump"], ["2027-06", "jump"], ["2025-10", "withdrawn"]);
  const r = await run(dir, sources(us, jp), now);
  assert.deepEqual(r.stale.map((line) => line.slice(0, 37)), [`${US}: known: 2026-09, withdr`, `${US}: known: 2026-10, jump: `, `${US}: known: 2027-06, jump: `].map((line) => line.slice(0, 37)));
  for (const line of r.stale) assert.match(line, /no longer applies/);
  assert.equal(r.changed.length, SERIES.length);
});
test("a bad entry stops the run before any source is asked", async () => {
  SERIES[0]!.known = [{ month: "2026-9", reason: "jump", note: "x" }];
  let asked = 0;
  await assert.rejects(run(dir, { bls: async () => { asked++; return us; }, tokyo: async () => jp }, now), /us\.bls\.ap\.eggs: known\[0\]\.month: /);
  assert.equal(asked, 0);
});
test("the list is our working note and stays out of the registry", async () => {
  await run(dir, sources(us, jp), now);
  for (const row of read(dir, "registry.json").series) assert.ok(!("known" in row));
});

// --- writing ---------------------------------------------------------------------

test("build.json is written first and the series last", async () =>
  assert.deepEqual((await run(dir, sources(us, jp), now)).wrote, ["build.json", "corrections.json", "registry.json", "cpi.json", "spending.json", ...THINGS.map(({ id }) => `things/${id}.json`), ...SERIES.map(({ id }) => `series/${id}.json`)]));
test("a run that died while writing is repaired by the next, which still lists the revision", async () => {
  await run(dir, sources(us, jp), now);
  const revised = sources(withValue(us, "2024-03", 9.9), jp), item = join(dir, "things/eggs.json");
  chmodSync(item, 0o444);
  await assert.rejects(run(dir, revised, later), /EACCES/);
  chmodSync(item, 0o644);
  const r = await run(dir, revised, later);
  assert.deepEqual(r.revised.map((one) => one.month), ["2024-03"]);
  assert.deepEqual(read(dir, "build.json").revised, r.revised);
  assert.deepEqual(read(dir, "things/eggs.json").US.prices, withValue(us, "2024-03", 9.9));
  assert.deepEqual((await run(dir, revised, later)).wrote, []);
});
test("a missing build.json comes back with the date of the newest series, and nothing under changed", async () => {
  await run(dir, sources(us, jp), now);
  await run(dir, sources(withValue(us, "2024-03", 9.9), jp), later);
  rmSync(join(dir, "build.json"));
  const r = await run(dir, sources(withValue(us, "2024-03", 9.9), jp), new Date("2027-01-01T01:00:00Z"));
  assert.deepEqual([r.wrote, r.changed], [["build.json"], []]);
  const { data_changed_at, changed, revised } = read(dir, "build.json");
  assert.deepEqual({ data_changed_at, changed, revised }, { data_changed_at: iso(later), changed: [], revised: [] });
});

// --- what counts as a change -----------------------------------------------------

test("a newest month without a figure is left off", async () => {
  await run(dir, sources(us, [...jp, ["2026-12", null]]), now);
  assert.equal(read(dir, "series/jp.rps.tokyo.eggs.json").period.last, "2026-11");
});
test("a preliminary mark that goes away is a change and no revision", async () => {
  await run(dir, sources([...us.slice(0, -1), ["2026-11", 2.301, "p"]], jp), now);
  const r = await run(dir, sources([...us.slice(0, -1), ["2026-11", 2.301]], jp), later);
  assert.deepEqual([r.changed, r.revised], [["us.bls.ap.eggs"], []]);
});
test("a late figure for a month that had none is a revision from no value", async () => {
  await run(dir, sources(us, jp), now);
  const r = await run(dir, sources(withValue(us, "2025-10", 2.5), jp), later);
  assert.deepEqual(r.revised, [{ series: "us.bls.ap.eggs", month: "2025-10", from: null, to: 2.5 }]);
});
test("build.json tells of the last run that changed a value", async () => {
  await run(dir, sources(us, jp), now);
  const r = await run(dir, sources(withValue(us, "2024-03", 9.9), jp), later);
  await run(dir, sources(withValue(us, "2024-03", 9.9), jp), new Date("2027-01-01T01:00:00Z"));
  const { data_changed_at, changed, revised } = read(dir, "build.json");
  assert.deepEqual({ data_changed_at, changed, revised }, { data_changed_at: iso(later), changed: r.changed, revised: r.revised });
});
test("first_seen stays with the newest month, and fetched_at follows any change", async () => {
  await run(dir, sources(us, jp), now);
  await run(dir, sources(withValue(us, "2024-03", 9.9), [...jp, ["2026-12", 330]]), later);
  const times = () => Object.fromEntries(read(dir, "registry.json").series.slice(0, 2).map((row) => [row.id, [row.first_seen, row.fetched_at]]));
  assert.deepEqual(times(), { "us.bls.ap.eggs": [iso(now), iso(later)], "jp.rps.tokyo.eggs": [iso(later), iso(later)] });
  // a third run: each row keeps its own time, not its neighbour's
  const third = new Date("2027-01-01T01:00:00Z");
  await run(dir, sources(withValue(us, "2024-03", 9.8), [...jp, ["2026-12", 330]]), third);
  assert.deepEqual(times(), { "us.bls.ap.eggs": [iso(now), iso(third)], "jp.rps.tokyo.eggs": [iso(later), iso(later)] });
});
test("a stored registry with a broken time stops the run", async () => {
  await run(dir, sources(us, jp), now);
  put(dir, "registry.json", textOf(dir, "registry.json").replace(`"first_seen": "${iso(now)}"`, '"first_seen": "yesterday"'));
  await assert.rejects(run(dir, sources(us, jp), later), /registry\.json: series\[0\]\.first_seen: /);
});
test("a stored value that is text stops the run", async () => {
  await run(dir, sources(us, jp), now);
  put(dir, "series/us.bls.ap.eggs.json", textOf(dir, "series/us.bls.ap.eggs.json").replace('["2019-01", 7]', '["2019-01", "7"]'));
  await assert.rejects(run(dir, sources(us, jp), later), /corrections\.json: corrections\[0\]\.from: /);
});
test("a word of ours that changed reaches the files at the next run, and is no change of data", async () => {
  await run(dir, sources(us, jp), now);
  const today = snapshot(dir);
  const outdate = (name: string, word: string) => put(dir, name, textOf(dir, name).replaceAll(word, "an older word"));
  outdate("registry.json", "U.S. city average");
  outdate("things/eggs.json", "a dozen");
  outdate("series/us.bls.ap.eggs.json", "USD per dozen");
  const r = await run(dir, sources(us, jp), later);
  assert.deepEqual([r.changed, r.revised], [[], []]);
  assert.deepEqual(r.wrote.sort(), ["registry.json", "series/us.bls.ap.eggs.json", "things/eggs.json"]);
  assert.deepEqual(snapshot(dir), today);
});
test("no run writes the seed", async () => {
  const before = textOf(dir, SEED);
  await run(dir, sources(us, jp), now);
  await run(dir, sources(us, [...jp, ["2026-12", 330]]), later);
  assert.equal(textOf(dir, SEED), before);
});

// --- when the US office gives no answer ---------------------------------------------

const refused = async (): Promise<never> => { throw new NoAnswer("BLS refused: REQUEST?NOT?PROCESSED: the daily threshold"); };
const BLS = "U.S. Bureau of Labor Statistics";

test("no answer from BLS: Japan's new month is taken, the US figures stay, and the log and build.json say so", async () => {
  await run(dir, sources(us, jp), now);
  const before = snapshot(dir);
  const r = await run(dir, { ...sources(us, [...jp, ["2026-12", 330]]), bls: refused }, later);
  assert.deepEqual(r.changed, ["jp.rps.tokyo.eggs"]);
  for (const { id } of SERIES.filter(({ fetch }) => fetch.via === "bls")) assert.equal(textOf(dir, `series/${id}.json`), before[`series/${id}.json`], id);
  assert.deepEqual(read(dir, "build.json").no_answer, [{ source: BLS, since: day(later) }]);
  assert.deepEqual(r.warnings, ["No answer from BLS since 2026-12-31; the US prices stay as they were, up to 2026-11. BLS refused: REQUEST?NOT?PROCESSED: the daily threshold"]);
});
test("while it lasts, build.json keeps the first day and is not written again; with the next answer it is empty", async () => {
  await run(dir, sources(us, jp), now);
  const first = read(dir, "build.json");
  assert.deepEqual(first.no_answer, []);
  assert.deepEqual((await run(dir, { ...sources(us, jp), bls: refused }, later)).wrote, ["build.json"]);
  assert.deepEqual(read(dir, "build.json"), { ...first, no_answer: [{ source: BLS, since: day(later) }] });
  assert.deepEqual((await run(dir, { ...sources(us, jp), bls: refused }, third)).wrote, []);
  const r = await run(dir, sources(us, jp), third);
  assert.deepEqual([r.wrote, r.warnings, read(dir, "build.json")], [["build.json"], [], first]);
});
test("no answer for months still stops the run, once the stored figures are too old", async () => {
  await run(dir, sources(us, jp), now);
  const ahead = { ...sources(us, [...jp, ["2026-12", 330], ["2027-01", 331]]), bls: refused };
  await run(dir, ahead, new Date("2027-02-28T01:00:00Z"));
  await assert.rejects(run(dir, ahead, new Date("2027-03-01T01:00:00Z")), /us\.bls\.ap\.eggs: 2026-11: .*three months/);
});
test("on a first run there is nothing to keep, so no answer stops it", async () => {
  await assert.rejects(run(dir, { ...sources(us, jp), bls: refused }, now), /us\.bls\.ap\.eggs: BLS refused/);
  assert.deepEqual(snapshot(dir), {});
});
test("no answer from a Japanese office stops the run", async () => {
  await run(dir, sources(us, jp), now);
  await assert.rejects(run(dir, { ...sources(us, jp), tokyo: refused }, later), /jp\.rps\.tokyo\.eggs: /);
});
test("a US answer that arrives and is wrong stops the run", async () => {
  await run(dir, sources(us, jp), now);
  await assert.rejects(run(dir, { ...sources(us, jp), bls: async () => { throw new Error("BLS sent something that is not JSON"); } }, later), /not JSON/);
});

// --- a corrected month of the later things -------------------------------------------

test("October's rice, corrected: noticed with December's prices, and on the list of corrections", async () => {
  const real = (name: string) => JSON.parse(readFileSync(`data/${name}.json`, "utf8")).points as Point[];
  const stored = real("series/jp.rps.tokyo.rice").filter(([m]) => m <= "2026-11"), october = valueAt(stored, "2026-10")!;
  put(dir, "seed/jp.rps.tokyo.rice.json", readFileSync("data/seed/jp.rps.tokyo.rice.json", "utf8"));
  const rice = (points: Point[]) => ({ ...sources(us, jp), others: { ...OTHERS, "1002": points } });
  await run(dir, rice(stored), now);
  await run(dir, { ...rice([...withValue(stored, "2026-10", october - 50), ["2026-12", 3385]]) }, later);
  assert.deepEqual(corrections(), [{ kind: "figure", series: "jp.rps.tokyo.rice", month: "2026-10", from: october, to: october - 50, noticed: day(later) }]);
});

// --- corrections: a list that only grows -------------------------------------------

const corrections = () => (read(dir, "corrections.json") as any).corrections;
const day = (time: Date) => iso(time).slice(0, 10);
const third = new Date("2027-01-01T01:00:00Z");

test("a first run starts an empty list, and a new month adds nothing to it", async () => {
  await run(dir, sources(us, jp), now);
  assert.deepEqual(read(dir, "corrections.json"), { contract: 1, corrections: [] });
  await run(dir, sources([...us, ["2026-12", 2.4]], jp), later);
  assert.deepEqual(corrections(), []);
});
test("a corrected figure is kept, and stays when the next runs correct another or nothing", async () => {
  await run(dir, sources(us, jp), now);
  const once = withValue(us, "2024-03", 6.9), twice = withValue(once, "2024-02", 6.8);
  const first = { kind: "figure", series: "us.bls.ap.eggs", month: "2024-03", from: valueAt(us, "2024-03"), to: 6.9, noticed: day(later) };
  await run(dir, sources(once, jp), later);
  assert.deepEqual(corrections(), [first]);
  await run(dir, sources(twice, jp), third);
  assert.deepEqual(corrections(), [first, { ...first, month: "2024-02", from: valueAt(us, "2024-02"), to: 6.8, noticed: day(third) }]);
  assert.deepEqual((await run(dir, sources(twice, jp), third)).wrote, []);
});
test("a figure that comes late is no correction; one that is withdrawn is, with nothing in its place", async () => {
  await run(dir, sources(us, jp), now);
  await run(dir, sources(withValue(us, "2025-10", 2.4), jp), later);
  assert.deepEqual(corrections(), []);
  know("us.bls.ap.eggs", ["2024-03", "withdrawn"]);
  await run(dir, sources(withValue(withValue(us, "2025-10", 2.4), "2024-03", null), jp), third);
  assert.deepEqual(corrections().map(({ month, to }: any) => [month, to]), [["2024-03", null]]);
});
test("a run that died after the list was written does not enter a correction twice; the same correction made again later is a new one", async () => {
  await run(dir, sources(us, jp), now);
  const old = textOf(dir, "series/us.bls.ap.eggs.json"), once = withValue(us, "2024-03", 6.9);
  await run(dir, sources(once, jp), later);
  put(dir, "series/us.bls.ap.eggs.json", old);
  await run(dir, sources(once, jp), third);
  assert.equal(corrections().length, 1);
  await run(dir, sources(us, jp), third);
  await run(dir, sources(once, jp), third);
  assert.deepEqual(corrections().map(({ to }: any) => to), [6.9, valueAt(us, "2024-03"), 6.9]);
});
test("a list that is gone, or is not as we wrote it, stops the run", async () => {
  await run(dir, sources(us, jp), now);
  rmSync(join(dir, "corrections.json"));
  await assert.rejects(run(dir, sources(us, jp), later), /corrections\.json: is gone/);
  put(dir, "corrections.json", '{ "contract": 1, "corrections": [{ "kind": "figure" }] }');
  await assert.rejects(run(dir, sources(us, jp), later), /corrections\.json: corrections\[0\]\.series: missing/);
});
test("a list that lacks the last run's correction stops the run", async () => {
  await run(dir, sources(us, jp), now);
  await run(dir, sources(withValue(us, "2024-03", 6.9), jp), later);
  put(dir, "corrections.json", toText({ contract: 1, corrections: [] }));
  await assert.rejects(run(dir, sources(withValue(us, "2024-03", 6.9), jp), third), /corrections\.json: us\.bls\.ap\.eggs, 2024-03: .*build\.json/);
});

/** The index as it stood on the base before: other values, another base, another file. */
function onTheOldBase(): void {
  for (const { id } of CPI_SERIES) {
    const file = read(dir, `series/${id}.json`);
    put(dir, `series/${id}.json`, toText({ ...file, unit: "2020 = 100", source_id: file.source_id.replace("000040482943", "000032103842"), points: file.points.map(([m]) => [m, 112.3]) }));
  }
}
test("a new base is one entry for each series, and none of its months is a correction", async () => {
  await run(dir, sources(us, jp), now);
  onTheOldBase();
  const r = await run(dir, sources(us, jp), later);
  assert.deepEqual(corrections(), CPI_SERIES.map(({ id }) => ({ kind: "base", series: id, from: "2020 = 100", to: "2025 = 100", noticed: day(later) })));
  assert.deepEqual([r.revised, r.changed], [[], CPI_SERIES.map(({ id }) => id)]);
  assert.deepEqual((await run(dir, sources(us, jp), third)).wrote, []);
});
test("until a person has entered the new base, hundreds of changed months stop the run", async () => {
  await run(dir, sources(us, jp), now);
  const rebased = async () => new Map(CPI_SERIES.map(({ code }) => [code, index(95).get(code)!.map(([m]): Point => [m, 89])]));
  await assert.rejects(run(dir, { ...sources(us, jp), cpi: rebased }, later), /jp\.cpi\.all: 683 stored months changed in one run/);
  assert.deepEqual(corrections(), []);
});
test("a new base does not let another column take a series' place", async () => {
  await run(dir, sources(us, jp), now);
  onTheOldBase();
  const name = "series/jp.cpi.food.json";
  put(dir, name, textOf(dir, name).replace("/ 0002", "/ 0003"));
  await assert.rejects(run(dir, sources(us, jp), later), /jp\.cpi\.food\.json: source_id: was made from/);
});

// --- the files -------------------------------------------------------------------

test("the series files and the things pass their validators too", async () => {
  await run(dir, sources(us, jp), now);
  for (const def of SERIES) assert.deepEqual(validateSeries(read(dir, `series/${def.id}.json`), def), []);
  for (const { id } of THINGS) assert.deepEqual(validateThing(read(dir, `things/${id}.json`), read(dir, "registry.json") as any), []);
});
test("two spaces, a list of single values on one line, a final newline", () =>
  assert.equal(
    toText({ row: { range: [0.5, 12], events: [], inputs: ["a", "b"] }, list: [{ a: null }] }),
    '{\n  "row": {\n    "range": [0.5, 12],\n    "events": [],\n    "inputs": ["a", "b"]\n  },\n  "list": [\n    {\n      "a": null\n    }\n  ]\n}\n',
  ));
test("the text reads back as the same value, whatever a word holds", () => {
  const value = { words: ["a, b", "[\n  1,\n  2\n]", 'say "[]"', "{x}"], points: [["2019-01", 1.5], ["2019-02", null]] };
  assert.deepEqual(JSON.parse(toText(value)), value);
});

// --- the command line, and months ------------------------------------------------

test("a warning is one line for GitHub, and nothing in it can pass for another command", () =>
  assert.equal(warningLine("100% away\r\n::error::x"), "::warning title=US prices::100%25 away%0D%0A::error::x"));
test("the workflow is told whether there is something to commit", () => {
  const said: string[] = [];
  const file = join(dir, "output");
  for (const [wrote, output] of [[["registry.json"], file], [[], file], [[], undefined]] as const) announce([...wrote], output, (line) => said.push(line));
  assert.deepEqual(said, ["changed=true", "changed=false", "changed=false"]);
  assert.equal(textOf(dir, "output"), "changed=true\nchanged=false\n");
});
test("the month after", () => assert.deepEqual([monthAfter("2020-11"), monthAfter("2020-12")], ["2020-12", "2021-01"]));
