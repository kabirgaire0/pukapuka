// Task T2 of coordination/plans/2026-12-30-spikes-and-first-slice.md: the US source.
// No test here opens a connection. The recorded answer is described in fixtures/bls/README.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NoAnswer } from "../../pipeline/http.ts";
import { changeSince2019, mean2019 } from "../../pipeline/derive.ts";
import { fetchBls, parseBls } from "../../pipeline/sources/bls.ts";

// Part 1: the plan's nine tests, unchanged.

const body = readFileSync(new URL("../../fixtures/bls/eggs-2019-2026.json", import.meta.url), "utf8");
const points = parseBls(body, "APU0000708111", 2019);
const at = (m: string) => points.find(([month]) => month === m)?.[1];
test("November 2026 is 2.301", () => assert.equal(at("2026-11"), 2.301));
test("October 2025 has no value", () => assert.equal(at("2025-10"), null));
test("the 2019 mean is 1.396", () => assert.equal(Math.round(mean2019(points) * 1000) / 1000, 1.396));
test("up 64.8% since 2019", () => assert.equal(Math.round(changeSince2019(points, "2026-11")! * 10) / 10, 64.8));
test("every month from 2019-01 is present once", () => assert.equal(points.length, 95));
test("a refusal with status 200 is an error", () => assert.throws(() => parseBls('{"status":"REQUEST_NOT_PROCESSED","message":["x"],"Results":{}}', "APU0000708111", 2019), /BLS refused/));
test("markup in a value is an error", () => assert.throws(() => parseBls(body.replace('"2.301"', '"<b>2.301</b>"'), "APU0000708111", 2019), /2026-11.*not a number/));
test("an exponent is not a price", () => assert.throws(() => parseBls(body.replace('"2.301"', '"2e3"'), "APU0000708111", 2019), /2026-11.*not a number/));
test("another series in the answer is an error", () => assert.throws(() => parseBls(body, "APU0000709112", 2019), /series/));

// Part 2: what the plan's list leaves open, on small answers in the shape of the recorded one.

const ID = "APU0000708111";
const row = (month: string, value: unknown, code?: string) =>
  ({ year: month.slice(0, 4), period: `M${month.slice(5)}`, periodName: "x", value, footnotes: [code === undefined ? {} : { code, text: "x" }] });
const answer = (rows: unknown[], message: unknown = []) =>
  JSON.stringify({ status: "REQUEST_SUCCEEDED", responseTime: 1, message, Results: { series: [{ seriesID: ID, data: rows }] } });
const parse = (...rows: unknown[]) => parseBls(answer(rows), ID, 2019);

// The months.

test("the recorded months run in order, and October 2025 is the only one without a value", () => {
  const months = Array.from({ length: 95 }, (_, i) => `${2019 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
  assert.deepEqual(points.map(([month]) => month), months);
  assert.deepEqual(points.filter(([, value]) => value === null), [["2025-10", null]]);
});

test("a month the answer leaves out has no value, at the start too", () =>
  assert.deepEqual(parse(row("2019-04", "1.6"), row("2019-02", "1.5")), [["2019-01", null], ["2019-02", 1.5], ["2019-03", null], ["2019-04", 1.6]]));

test("the series ends at its newest value", () =>
  assert.deepEqual(parse(row("2019-03", "-", "X"), row("2019-02", "1.6"), row("2019-01", "1.5")), [["2019-01", 1.5], ["2019-02", 1.6]]));

test("the average of a year is skipped", () =>
  assert.deepEqual(parse(row("2019-13", "9.9"), row("2019-01", "1.5")), [["2019-01", 1.5]]));

test("a row that names no month is an error", () => {
  const good = row("2019-01", "1.5");
  for (const wrong of [{ period: "Q01" }, { period: "M14" }, { period: "M00" }, { period: "M1" }, { period: 1 }, { year: "19" }, { year: "2019 " }, { year: 2019 }]) {
    assert.throws(() => parse({ ...good, ...wrong }), /not a month/, JSON.stringify(wrong));
  }
  assert.throws(() => parse(null), /not a month/);
});

test("the same month twice is an error", () =>
  assert.throws(() => parse(row("2019-01", "1.5"), row("2019-01", "1.6")), /2019-01.*twice/));

test("a month outside the years asked for is an error", () => {
  assert.throws(() => parse(row("2018-12", "1.5")), /2018-12.*not asked for/);
  assert.throws(() => parseBls(answer([row("2020-01", "1.5")]), ID, 2019, 2019), /2020-01.*not asked for/);
});

// The values and their marks.

test("only a dash means no value", () => {
  for (const value of ["", " ", "--", "...", "N/A", "1.", ".5", "-1.5", "+1.5", "1,5", " 1.5", "1.5\n", null, 1.5]) {
    assert.throws(() => parse(row("2019-01", value)), /2019-01.*not a number/, JSON.stringify(value));
  }
});

test("a preliminary value is marked", () =>
  assert.deepEqual(parse(row("2019-02", "1.6", "P"), row("2019-01", "1.5")), [["2019-01", 1.5], ["2019-02", 1.6, "p"]]));

test("a mark we do not know stops the run", () => {
  assert.throws(() => parse(row("2019-01", "1.5", "Z")), /2019-01.*footnote Z/);
  assert.throws(() => parse(row("2019-01", "1.5", "X")), /2019-01.*footnote X/, "a number marked as unavailable");
  assert.throws(() => parse(row("2019-01", "-", "P")), /2019-01.*footnote P/, "no number, marked as preliminary");
  assert.throws(() => parse({ ...row("2019-01", "1.5"), footnotes: [{ text: "a note without a code" }] }), /2019-01.*footnote/);
  assert.throws(() => parse({ ...row("2019-01", "1.5"), footnotes: undefined }), /2019-01.*footnote/);
});

// Answers that are not the data we asked for.

test("a page instead of data is an error", () =>
  assert.throws(() => parseBls("<!DOCTYPE html><title>Maintenance</title>", ID, 2019), /BLS.*not JSON/));

test("an answer of another shape is an error", () => {
  const ok = '"status":"REQUEST_SUCCEEDED","message":[]';
  for (const text of ["null", "[]", "{}", `{${ok}}`, `{${ok},"Results":[]}`, `{${ok},"Results":{"series":[]}}`, `{${ok},"Results":{"series":[{"seriesID":"${ID}"}]}}`]) {
    assert.throws(() => parseBls(text, ID, 2019), /BLS refused|series/, text);
  }
  const two = JSON.parse(body);
  two.Results.series.push(two.Results.series[0]);
  assert.throws(() => parseBls(JSON.stringify(two), ID, 2019), /series/, "two series");
});

test("an answer without any value is an error", () => {
  assert.throws(() => parse(), /no value/);
  assert.throws(() => parse(row("2019-01", "-", "X")), /no value/);
});

test("a year that has no figure yet is not an error", () => {
  const message = "No Data Available for Series APU0000708111 Year: 2027"; // recorded: normal every January
  assert.deepEqual(parseBls(body.replace('"message":[]', `"message":["${message}"]`), ID, 2019), points);
});

test("a range cut short by the service is an error", () => {
  const message = "Year range has been reduced to the system-allowed limit of 10 years."; // recorded: it drops the newest years
  assert.throws(() => parseBls(answer([row("2019-01", "1.5")], [message]), ID, 2019), /BLS says: Year range has been reduced/);
});

test("text from outside cannot start a line of its own in the log", () => {
  const bad = "x\n::warning::y\u001b[31m";
  const texts = [
    JSON.stringify({ status: bad, message: [bad], Results: {} }),
    answer([row("2019-01", "1.5")], [bad]),
    answer([{ ...row("2019-01", "1.5"), period: bad }]),
    answer([row("2019-01", bad)]),
    answer([row("2019-01", "1.5", bad)]),
  ];
  for (const text of texts) assert.throws(() => parseBls(text, ID, 2019), (error: Error) => /^[ -~]{1,500}$/.test(error.message), text);
  assert.throws(() => parse(row("2019-01", "9".repeat(5000) + "x")), (error: Error) => error.message.length < 300);
});

// The request.

test("asks for one series and the years given", async () => {
  let address = "";
  let sent: RequestInit | undefined;
  const spy = (async (url, init) => { address = String(url); sent = init; return new Response(body); }) as typeof fetch;
  assert.deepEqual(await fetchBls([ID], 2019, 2026, spy), new Map([[ID, points]]));
  assert.equal(address, "https://api.bls.gov/publicAPI/v1/timeseries/data/");
  assert.equal(sent?.method, "POST");
  assert.equal(new Headers(sent?.headers).get("content-type"), "application/json");
  assert.equal(sent?.body, '{"seriesid":["APU0000708111"],"startyear":"2019","endyear":"2026"}');
});

test("a span of more than ten years is refused before anything is asked", async () => {
  let asked = 0;
  const spy = (async () => { asked++; return new Response(body); }) as typeof fetch;
  await assert.rejects(fetchBls([ID], 2019, 2029, spy), /2019 to 2029.*10 years/);
  assert.equal(asked, 0);
  assert.deepEqual((await fetchBls([ID], 2019, 2028, spy)).get(ID), points);
});

test("an answer over 2,000,000 bytes is an error", () =>
  assert.rejects(fetchBls([ID], 2019, 2026, async () => new Response(" ".repeat(2_000_001))), /over 2000000 bytes/));

test("months after the last year asked for are an error", () =>
  assert.rejects(fetchBls([ID], 2019, 2025, async () => new Response(body)), /2026-\d\d.*not asked for/));

// Several series, one request.

const MILK = "APU0000709112";
const both = (...series: [string, unknown[]][]) => async () =>
  new Response(JSON.stringify({ status: "REQUEST_SUCCEEDED", message: [], Results: { series: series.map(([seriesID, data]) => ({ seriesID, data })) } }));
const eggRows = [row("2019-01", "1.5")], milkRows = [row("2019-02", "2.9"), row("2019-01", "2.8")];

test("several series come from one request, each under its own name, in whatever order BLS sends them", async () => {
  const sent: unknown[] = [];
  const answers = both([MILK, milkRows], [ID, eggRows]);
  const spy = (async (_url, init) => { sent.push(JSON.parse(String(init?.body)).seriesid); return answers(); }) as typeof fetch;
  const found = await fetchBls([ID, MILK], 2019, 2026, spy);
  assert.deepEqual(sent, [[ID, MILK]]);
  assert.deepEqual([found.get(ID), found.get(MILK)], [[["2019-01", 1.5]], [["2019-01", 2.8], ["2019-02", 2.9]]]);
});
test("a series that is missing, doubled or not asked for is an error", async () => {
  await assert.rejects(fetchBls([ID, MILK], 2019, 2026, both([ID, eggRows])), /APU0000709112/);
  await assert.rejects(fetchBls([ID, MILK], 2019, 2026, both([ID, eggRows], [ID, eggRows])), /series/);
  await assert.rejects(fetchBls([ID], 2019, 2026, both([ID, eggRows], [MILK, milkRows])), /series/);
});
test("an error names the series it was found in", () =>
  assert.rejects(fetchBls([ID, MILK], 2019, 2026, both([ID, eggRows], [MILK, [row("2019-01", "x")]])), /^Error: APU0000709112: 2019-01: x is not a number/));

test("a refusal for the day and a server that is away are no answer; an answer we cannot read is an error like any other", async () => {
  const from = (response: () => Response) => fetchBls([ID], 2019, 2026, async () => response());
  const refusal = JSON.stringify({ status: "REQUEST_NOT_PROCESSED", responseTime: 0, message: ["the daily threshold has been reached"], Results: {} });
  await assert.rejects(from(() => new Response(refusal)), NoAnswer);
  for (const status of [403, 429, 500, 503]) await assert.rejects(from(() => new Response("away", { status })), NoAnswer);
  await assert.rejects(from(() => { throw new TypeError("fetch failed"); }), NoAnswer);
  for (const body of ["<html>", JSON.stringify({ status: "REQUEST_FAILED", message: ["Invalid series"] }), JSON.stringify({ status: "REQUEST_SUCCEEDED", message: [], Results: { series: [] } })])
    await assert.rejects(from(() => new Response(body)), (error) => !(error instanceof NoAnswer));
});
