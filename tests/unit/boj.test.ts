// Task P1 of coordination/plans/2026-12-30-third-slice-items-and-switch.md: yen per dollar.
// No test here opens a connection. The recorded answer is described in fixtures/boj/README.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mean2019 } from "../../pipeline/derive.ts";
import { fetchBoj, parseBoj } from "../../pipeline/sources/boj.ts";

const parseUsdJpy = (body: string, from: string) => parseBoj(body, "FXERM07", from);
const fetchUsdJpy = (from: string, fetchImpl: typeof fetch) => fetchBoj("FXERM07", from, fetchImpl);

const body = readFileSync(new URL("../../fixtures/boj/usdjpy-2019-2026.json", import.meta.url), "utf8");
const points = parseUsdJpy(body, "2019-01");
const at = (m: string) => points.find(([month]) => month === m)?.[1];

// The recorded answer, with the values the plan pins.

test("November and October 2026", () => assert.deepEqual([at("2026-11"), at("2026-10")], [158.96, 157.89]));
test("the 2019 mean is 109.0133", () => assert.equal(Math.round(mean2019(points) * 10000) / 10000, 109.0133));
test("every month from 2019-01 to 2026-11, once and in order", () => {
  const months = Array.from({ length: 95 }, (_, i) => `${2019 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
  assert.deepEqual(points.map(([month]) => month), months);
});

// Small answers in the shape of the recorded one.

const recorded = JSON.parse(body);
/** The recorded answer cut to three months, with changes to its head and to its one series. */
function answer(series: Record<string, unknown> = {}, head: Record<string, unknown> = {}, dates: unknown = [201901, 201902, 201903], values: unknown = [108.97, 110.36, 111.22]): string {
  const one = { ...recorded.RESULTSET[0], VALUES: { SURVEY_DATES: dates, VALUES: values }, ...series };
  return JSON.stringify({ ...recorded, RESULTSET: [one], ...head });
}
const withLists = (dates: unknown, values: unknown) => () => parseUsdJpy(answer({}, {}, dates, values), "2019-01");

test("the short answer is a good one", () =>
  assert.deepEqual(parseUsdJpy(answer(), "2019-01"), [["2019-01", 108.97], ["2019-02", 110.36], ["2019-03", 111.22]]));

test("a month left out is an error, at the start, in the middle and over a year's end", () => {
  assert.throws(withLists([201902, 201903], [110.36, 111.22]), /2019-01 is missing/);
  assert.throws(withLists([201901, 201903], [108.97, 111.22]), /2019-02 is missing/);
  const dates = [...Array.from({ length: 12 }, (_, i) => 201901 + i), 202002];
  assert.throws(withLists(dates, dates.map(() => 109)), /2020-01 is missing/);
});
test("a month twice is an error", () => assert.throws(withLists([201901, 201902, 201902], [1, 2, 3].map((n) => 108 + n)), /2019-03 is missing/));
test("a date that is no month is an error", () => {
  for (const date of ["201902", 201913, 20190201, null, "::error::x"]) assert.throws(withLists([201901, date, 201903], [108.97, 110.36, 111.22]), /is not a month/, String(date));
});
test("a month without a rate is an error, unless only months without one follow", () => {
  assert.throws(withLists([201901, 201902, 201903], [108.97, null, 111.22]), /2019-02: null is not a rate/);
  assert.deepEqual(withLists([201901, 201902, 201903], [108.97, null, null])(), [["2019-01", 108.97]]);
  assert.throws(withLists([201901, 201902], [null, null]), /no rate/);
  assert.throws(withLists([], []), /no rate/);
});
test("a mark or a text in place of a rate is an error, on the newest month too", () => {
  for (const value of ["110.36", "ND", "", 0, -110.36, true, [110.36]]) {
    assert.throws(withLists([201901, 201902, 201903], [108.97, value, 111.22]), /2019-02: .* is not a rate/, JSON.stringify(value));
    assert.throws(withLists([201901, 201902], [108.97, value]), /2019-02: .* is not a rate/, JSON.stringify(value));
  }
});
test("more months than rates, or the other way round, is an error", () => {
  assert.throws(withLists([201901, 201902], [108.97]), /2 months and 1 rates/);
  assert.throws(withLists([201901], [108.97, 110.36]), /1 months and 2 rates/);
  assert.throws(withLists("201901", [108.97]), /not lists/);
});
test("another series, name, unit or frequency is an error that names the heading", () => {
  for (const [key, value] of [["SERIES_CODE", "FXERM08"], ["NAME_OF_TIME_SERIES", "US.Dollar/Yen Spot Rate at 9:00 in JST"], ["UNIT", "U.S. Dollar per Yen"], ["FREQUENCY", "DAILY"]] as const) {
    assert.throws(() => parseUsdJpy(answer({ [key]: value }), "2019-01"), new RegExp(`${key} is .*not as expected`), key);
    assert.throws(() => parseUsdJpy(answer({ [key]: undefined }), "2019-01"), new RegExp(`${key} is .*not as expected`), key);
  }
});
test("two series, or none, is an error", () => {
  for (const RESULTSET of [[], [recorded.RESULTSET[0], recorded.RESULTSET[0]], null, [null]]) assert.throws(() => parseUsdJpy(answer({}, { RESULTSET }), "2019-01"), /one series/);
});
test("a refusal in the bank's own words is an error", () =>
  assert.throws(() => parseUsdJpy('{"STATUS":400,"MESSAGEID":"M181005E","MESSAGE":"Invalid\\n::error::DB"}', "2019-01"), /refused: 400: Invalid\?::error::DB$/));
test("an answer cut off by the bank is an error", () => assert.throws(() => parseUsdJpy(answer({}, { NEXTPOSITION: 2 }), "2019-01"), /only a part/));
test("a page that is not JSON, or JSON that is no answer, is an error", () => {
  assert.throws(() => parseUsdJpy("<html>maintenance</html>", "2019-01"), /not JSON/);
  for (const text of ["null", "[]", "7"]) assert.throws(() => parseUsdJpy(text, "2019-01"), /refused/);
});

// The request.

test("one request, to the documented address, from the month asked for", async () => {
  const asked: string[] = [];
  const fake = (async (url: URL, init: RequestInit) => {
    asked.push(`${init.method} ${url}`);
    return new Response(answer({}, {}, [202611], [158.96]));
  }) as unknown as typeof fetch;
  assert.deepEqual(await fetchUsdJpy("2026-11", fake), [["2026-11", 158.96]]);
  assert.deepEqual(asked, ["GET https://www.stat-search.boj.or.jp/api/v1/getDataCode?format=json&lang=en&db=FM08&code=FXERM07&startDate=202611"]);
});
test("a month in another form is never sent", async () => {
  const never = (async () => { throw new Error("asked"); }) as unknown as typeof fetch;
  for (const from of ["202611", "2026-13", "2026-11&db=X"]) await assert.rejects(fetchUsdJpy(from, never), /is not a month/);
});

// The banks' interest rates, from recorded answers of 2026-12-30.
for (const [file, code, from, first, last, months] of [
  ["deposit-2022-2026", "DLDR121N", "2022-04", undefined, ["2026-12", 0.393], 57],
  ["deposit-1year-2022-2026", "DLDR43TL61YN", "2022-04", undefined, ["2026-12", 0.603], 57],
  ["loans-long-2019-2026", "DLLR2CIDBNL3", "2019-01", undefined, ["2026-11", 2.328], 95],
] as const) test(`${file}: every month, to the newest figure`, () => {
  const found = parseBoj(readFileSync(new URL(`../../fixtures/boj/${file}.json`, import.meta.url), "utf8"), code, from);
  assert.deepEqual([found.length, found.at(-1)], [months, last]);
  if (first !== undefined) assert.deepEqual(found[0], [from, first]);
});
test("one bank rate is not taken for another", () =>
  assert.throws(() => parseBoj(readFileSync(new URL("../../fixtures/boj/deposit-2022-2026.json", import.meta.url), "utf8"), "DLDR43TL61YN", "2022-04"), /SERIES_CODE/));
test("a series we do not know is not asked for", async () => assert.rejects(fetchBoj("FXERD04", "2026-11", async () => assert.fail("asked")), /not a series/));
