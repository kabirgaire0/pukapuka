// Task T1, the tests beside the plan's twelve (contract.test.ts holds those, unchanged).
// Step 1 of the plan has no test for lastMonth, for the registry, item, build and seed
// validators, or for contract points 8 to 12. Each test here was written and seen to fail
// before the code that makes it pass. The few marked "held at once" passed on their first
// run: they pin a decision that the code written for the plan's twelve already kept.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Point, SeriesDef } from "../../pipeline/contract.ts";
import { SERIES } from "../../pipeline/series-list.ts";
import { validateBuild, validateKnown, validateRegistry, validateSeed, validateSeries } from "../../pipeline/validate.ts";
import { changeSince2019, lastMonth, mean2019 } from "../../pipeline/derive.ts";

const us = SERIES.find((s) => s.id === "us.bls.ap.eggs")!;
const jp = SERIES.find((s) => s.id === "jp.rps.tokyo.eggs")!;
const month = (i: number) => `${2019 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
const TIME = "2026-12-30T01:00:00Z";

/** A deep copy with one change, so that every test starts from a well-formed file. */
const changed = <T>(value: T, change: (copy: any) => void): T => { const copy = structuredClone(value); change(copy); return copy; };

// --- the series file -----------------------------------------------------------

const series = (values: (number | null)[]) => ({
  contract: 1, id: us.id, unit: us.unit, frequency: "M",
  points: values.map((v, i) => [month(i), v]) as unknown[][],
  source: us.source, source_id: us.source_id,
  period: { first: "2019-01", last: month(values.length - 1) },
  fetched_at: TIME, pipeline: "pipeline/sources/bls.ts",
});
const seriesErrors = (f: unknown) => validateSeries(f, us).join("\n");
const good = series([1.5, 1.6, 1.7]);

for (const bad of [null, [], "a series", 7]) {
  test(`a series file that is ${JSON.stringify(bad)}, not an object`, () => assert.match(seriesErrors(bad), /^file: must be an object$/));
}
test("a key the series file lacks", () => assert.match(seriesErrors(changed(good, (f) => { delete f.source; })), /^source: missing$/m));
test("a series file of another contract", () => assert.match(seriesErrors({ ...good, contract: 2 }), /^contract: must be 1$/m));
for (const key of ["id", "unit", "frequency", "source", "source_id"] as const) {
  test(`a series file whose ${key} is not ours`, () => assert.match(seriesErrors({ ...good, [key]: "<b>not ours</b>" }), new RegExp(`^${key}: must be ours`, "m")));
}
test("period.last that is not the last month of points", () =>
  assert.match(seriesErrors({ ...good, period: { first: "2019-01", last: "2019-05" } }), /^period\.last: .*2019-03/m));
test("period.first that is not 2019-01", () =>
  assert.match(seriesErrors({ ...good, period: { first: "2019-02", last: "2019-03" } }), /^period\.first: must be ours, "2019-01"$/m));
test("a key inside period that the contract does not know", () =>
  assert.match(seriesErrors({ ...good, period: { first: "2019-01", last: "2019-03", note: "x" } }), /^period\.note: unknown key$/m));
for (const bad of ["2026-12-30 10:00", "2026-12-30T01:00:00+09:00", "2026-13-40T01:00:00Z", "2026-02-30T01:00:00Z", 1798592400]) {
  test(`fetched_at ${JSON.stringify(bad)} is not a time in UTC`, () => assert.match(seriesErrors({ ...good, fetched_at: bad }), /^fetched_at: must be a time in UTC/m));
}
for (const bad of ["<script>", "../run.ts", "pipeline/run.js", ""]) {
  test(`pipeline ${JSON.stringify(bad)} is not one of our modules`, () => assert.match(seriesErrors({ ...good, pipeline: bad }), /^pipeline: /m));
}
test("points that are not a list", () => assert.match(seriesErrors({ ...good, points: { "2019-01": 1.5 } }), /^points: must be a list$/m));
for (const bad of ["2019-02", ["2019-02"], ["2019-02", 1.6, "p", "x"]]) {
  test(`a point ${JSON.stringify(bad)} is not a pair or a marked pair`, () =>
    assert.match(seriesErrors(changed(good, (f) => { f.points[1] = bad; })), /^points\[1\]: must be \[month, value\]/m));
}
for (const bad of ["2019-2", "2019-13", "201902", 201902]) {
  test(`a month written ${JSON.stringify(bad)}`, () =>
    assert.match(seriesErrors(changed(good, (f) => { f.points[1][0] = bad; })), /^points\[1\]: the month must be written YYYY-MM$/m));
}
test("a month given twice", () => assert.match(seriesErrors(changed(good, (f) => { f.points[1][0] = "2019-01"; })), /^2019-01: out of order or repeated$/m));
test("one skipped month is one message", () =>
  assert.deepEqual(validateSeries(changed(good, (f) => { f.points.splice(1, 1); }), us), ["2019-02: missing"]));
test("a gap of several months is one message that counts them", () =>
  assert.match(
    seriesErrors({ ...good, points: [["2019-01", 1.5], ["2019-05", 1.6]], period: { first: "2019-01", last: "2019-05" } }),
    /^2019-02: missing \(3 months are missing before 2019-05\)$/m,
  ));
test("a mark other than p", () => assert.match(seriesErrors(changed(good, (f) => { f.points[0] = ["2019-01", 1.5, "e"]; })), /^2019-01: the only mark is "p"$/m));
test("a value marked p is well-formed (held at once)", () =>
  assert.deepEqual(validateSeries(changed(good, (f) => { f.points[2] = ["2019-03", 1.7, "p"]; }), us), []));
for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
  test(`${bad} is not a value`, () => assert.match(seriesErrors(changed(good, (f) => { f.points[1][1] = bad; })), /^2019-02: the value must be a number or null$/m));
}
test("no points at all", () =>
  assert.match(seriesErrors({ ...good, points: [], period: { first: "2019-01", last: "2019-01" } }), /^2019-01: missing$/m));
test("a value with more digits than the provider prints", () =>
  assert.match(seriesErrors(series([1.5, 1.2345])), /^2019-02: 1\.2345 has more digits after the point than the provider prints \(3\)$/m));
test("a value just below the lowest or above the highest is outside", () => {
  for (const bad of [0.499, 12.001]) assert.match(seriesErrors(series([1.5, bad])), /^2019-02: .* is outside the range 0\.5 to 12$/m);
});
test("the ends of the range are inside it (held at once)", () => assert.deepEqual(validateSeries(series([0.5, 12]), us), []));

// --- the months a person has looked at -------------------------------------------

const looked = (...known: unknown[]) => validateKnown({ ...us, known: known as SeriesDef["known"] }).join("\n");
const entry = { month: "2026-09", reason: "withdrawn", note: "The provider's notice of 2026-12-01." };
test("our own lists of months are well-formed", () => { for (const def of SERIES) assert.deepEqual(validateKnown(def), [], def.id); });
test("one month may be withdrawn and a jump, each once", () => {
  assert.equal(looked(entry, { ...entry, reason: "jump" }), "");
  assert.match(looked(entry, { ...entry, note: "again" }), /^known\[1\]: repeated$/);
});
test("a bad entry is refused", () => {
  for (const [key, bad] of [["month", "2026-9"], ["month", "2018-12"], ["reason", "odd"], ["note", " "]] as const) assert.match(looked({ ...entry, [key]: bad }), new RegExp(`^known\\[0\\]\\.${key}: `), key);
  assert.match(looked({ ...entry, until: "2027-01" }), /^known\[0\]\.until: unknown key$/);
});

// --- the registry --------------------------------------------------------------

const row = (d: SeriesDef, last = "2019-03") => {
  const { fetch: _fetch, known: _known, ...hand } = d;
  return { ...hand, first_period: "2019-01", last_period: last, released: null as string | null, first_seen: TIME, fetched_at: TIME };
};
const registry = () => ({ contract: 1 as const, series: [row(us), row(jp)] });
const registryErrors = (f: unknown) => validateRegistry(f).join("\n");
const badRow = (change: (r: any) => void) => registryErrors(changed(registry(), (f) => change(f.series[0])));

test("the rows made from our own list are a well-formed registry", () => assert.deepEqual(validateRegistry(registry()), []));
test("a registry that is not an object", () => assert.match(registryErrors([]), /^file: must be an object$/));
test("a registry of another contract", () => assert.match(registryErrors({ ...registry(), contract: 2 }), /^contract: must be 1$/m));
test("series that are not a list", () => assert.match(registryErrors({ contract: 1, series: {} }), /^series: must be a list$/m));
test("how a series is fetched stays out of the registry", () => assert.match(badRow((r) => { r.fetch = us.fetch; }), /^series\[0\]\.fetch: unknown key$/m));
test("a key a row lacks", () => assert.match(badRow((r) => { delete r.licence; }), /^series\[0\]\.licence: missing$/m));
test("two rows with one id", () =>
  assert.match(registryErrors(changed(registry(), (f) => { f.series[1].id = f.series[0].id; })), /^series\[1\]\.id: repeated/m));
for (const bad of ["../secrets", "US.Eggs", "eggs ", ""]) {
  test(`${JSON.stringify(bad)} is not one of our ids`, () => assert.match(badRow((r) => { r.id = bad; }), /^series\[0\]\.id: must be one of our ids/m));
}
for (const bad of ["javascript:alert(1)", "http://data.bls.gov/x", "//data.bls.gov/x", "https://data.bls.gov/a b"]) {
  test(`a link ${JSON.stringify(bad)} is not an https address`, () =>
    assert.match(badRow((r) => { r.source_url = bad; }), /^series\[0\]\.source_url: must be an https address$/m));
}
for (const bad of [[12, 0.5], [1, 1], [0.5], [0.5, "12"], "0.5-12"]) {
  test(`a range ${JSON.stringify(bad)}`, () => assert.match(badRow((r) => { r.range = bad; }), /^series\[0\]\.range: /m));
}
const oneBadField: [key: string, bad: unknown][] = [
  ["kind", "estimated"], ["country", "FR"], ["reference", "yes"], ["frequency", "Q"], ["seasonal_basis", "adjusted"],
  ["unit", ""], ["source", 7], ["notes", null], ["first_period", "2019"], ["last_period", "2018-12"], ["step_in", "yen"], ["last_period", "2026-11-30"],
  ["released", "soon"], ["first_seen", "2026-12-30"], ["fetched_at", "yesterday"], ["check_route", 2], ["check_route", ""],
  ["events", null], ["specification", "white eggs"],
  ["decimals", -1], ["decimals", 1.5], ["decimals", "3"], ["decimals", 101],
  ["max_step", 0], ["max_step", "15"], ["max_revised", -1], ["max_revised", 1.5], ["max_revised", "3"],
];
for (const [key, bad] of oneBadField) {
  test(`a row whose ${key} is ${JSON.stringify(bad)}`, () => assert.match(badRow((r) => { r[key] = bad; }), new RegExp(`^series\\[0\\]\\.${key}: `, "m")));
}
test("the limits of the two series, as the contract sets them", () => assert.deepEqual([us, jp].map((s) => [s.max_step, s.max_revised]), [[50, 3], [15, 3]]));
test("notes may be empty", () => assert.deepEqual(validateRegistry(changed(registry(), (f) => { f.series[0].notes = ""; })), []));
test("a release date is well-formed", () =>
  assert.deepEqual(validateRegistry(changed(registry(), (f) => { f.series[0].released = "2026-12-18"; })), []));

const event = { month: "2027-04", kind: "tax", note: { en: "A change of tax.", ja: "税率の変更。" }, source: "https://www.example.org/tax" };
test("an event and a specification are well-formed", () =>
  assert.deepEqual(
    validateRegistry(changed(registry(), (f) => { f.series[1].events = [event]; f.series[1].specification = { text: "鶏卵 1パック･10個", as_of: "2018-01" }; })),
    [],
  ));
const badEvent = (change: (e: any) => void) => badRow((r) => { r.events = [structuredClone(event)]; change(r.events[0]); });
test("an event of a kind the contract does not know", () => assert.match(badEvent((e) => { e.kind = "strike"; }), /^series\[0\]\.events\[0\]\.kind: /m));
test("an event whose month is not a month", () => assert.match(badEvent((e) => { e.month = "April 2027"; }), /^series\[0\]\.events\[0\]\.month: /m));
test("an event's note needs both languages", () => assert.match(badEvent((e) => { delete e.note.ja; }), /^series\[0\]\.events\[0\]\.note\.ja: missing$/m));
test("an event names the page it can be checked on", () => { assert.match(badEvent((e) => { delete e.source; }), /^series\[0\]\.events\[0\]\.source: missing$/m); assert.match(badEvent((e) => { e.source = "the tax agency"; }), /\.source: must be an https address$/m); });
test("an event that ends does not end before it begins", () => { assert.equal(badEvent((e) => { e.until = "2027-04"; }), ""); assert.match(badEvent((e) => { e.until = "2027-03"; }), /\.until: must not lie before 2027-04$/m); });
test("a key inside an event that the contract does not know", () =>
  assert.match(badEvent((e) => { e.url = "https://example.com"; }), /^series\[0\]\.events\[0\]\.url: unknown key$/m));
test("a specification needs its date", () =>
  assert.match(badRow((r) => { r.specification = { text: "white eggs" }; }), /^series\[0\]\.specification\.as_of: missing$/m));
test("a specification's date must be a date", () =>
  assert.match(badRow((r) => { r.specification = { text: "white eggs", as_of: "last year" }; }), /^series\[0\]\.specification\.as_of: /m));

// A derived row (Appendix A): the shape only. No series of the first slice is derived.
const derived = () => ({ ...row(us), id: "us.shape.derived", kind: "derived", formula: "a / b", inputs: [us.id] });
test("a derived row with its formula and inputs is well-formed", () =>
  assert.deepEqual(validateRegistry(changed(registry(), (f) => { f.series.push(derived()); })), []));
test("a derived row needs its formula", () =>
  assert.match(registryErrors(changed(registry(), (f) => { const d: Record<string, unknown> = derived(); delete d.formula; f.series.push(d); })), /^series\[2\]\.formula: missing$/m));
test("a derived row's inputs must be rows of the registry", () =>
  assert.match(registryErrors(changed(registry(), (f) => { f.series.push({ ...derived(), inputs: ["us.nowhere"] }); })), /^series\[2\]\.inputs\[0\]: /m));
test("a derived row names at least one input", () =>
  assert.match(registryErrors(changed(registry(), (f) => { f.series.push({ ...derived(), inputs: [] }); })), /^series\[2\]\.inputs: must name at least one series$/m));
test("a published row has no formula", () => assert.match(badRow((r) => { r.formula = "a / b"; }), /^series\[0\]\.formula: unknown key$/m));

// --- our own list --------------------------------------------------------------

test("the list: 21 things in both countries, four of the bank, thirteen of the index; the first two with the values the plan pins", () => {
  const count = (start: string) => SERIES.filter((s) => s.id.startsWith(start)).length;
  assert.deepEqual(["us.bls.ap.", "jp.rps.tokyo.", "jp.boj.", "jp.cpi."].map(count), [21, 21, 4, 13]);
  assert.equal(SERIES.length, 59);
  assert.equal(new Set(SERIES.map((s) => s.id)).size, SERIES.length);
  assert.ok(SERIES.filter((s) => s.fetch.via === "bls").length <= 25, "BLS answers at most 25 series in one request without a key");
  assert.deepEqual([us.source_id, us.unit, us.range, us.fetch], ["APU0000708111", "USD per dozen", [0.5, 12], { via: "bls", seriesId: "APU0000708111" }]);
  assert.deepEqual([jp.unit, jp.place, jp.range, jp.fetch], ["JPY per pack of 10, tax included", "Tokyo ward area", [100, 1000], { via: "estat-rps", itemCode: "1341" }]);
});
test("Japan's series is named by survey, table, item and area", () => assert.equal(jp.source_id, "00200571 / city table / item 1341 / area 13100"));
test("each series names the second route its audit uses", () => {
  assert.equal(jp.check_route, "Statistics Bureau of Japan, Retail Price Survey, Table 2 (Tokyo ward area)");
  // The seed of the later things comes from Table 2 itself, and their row says so.
  assert.match(SERIES.find((s) => s.id === "jp.rps.tokyo.rice")!.check_route!, /the months until 2025-11 are a seed from that table/);
  // None for a US series: the provider's pages and DBnomics' API shut programs out, the St. Louis Fed's legal page rules this use out.
  for (const { id, country, check_route } of SERIES) if (country === "US") assert.equal(check_route, null, id);
});
test("the digits each provider prints: three for US average prices, none for yen", () => assert.deepEqual([us.decimals, jp.decimals], [3, 0]));
test("the events of the first four; the others' stand in things.test.ts; no specification yet", () => {
  assert.deepEqual(["eggs", "milk", "bread", "petrol", "beer"].flatMap((id) => SERIES.find((s) => s.id === `jp.rps.tokyo.${id}`)!.events.map(({ month, kind }) => [id, month, kind])), [
    ["eggs", "2027-04", "tax"], ["milk", "2026-01", "wording"], ["milk", "2027-04", "tax"], ["bread", "2027-04", "tax"], ["petrol", "2019-10", "tax"], ["beer", "2019-10", "tax"],
  ]);
  for (const s of SERIES.filter((s) => s.events.some(({ kind }) => kind === "tax"))) assert.match(s.notes, /https:\/\/www\.nta\.go\.jp\//, `${s.id} names the source of its tax events`);
  for (const s of SERIES) assert.equal(s.specification, null);
});
test("the US rows: public domain as data.gov lists it, and what is not known about the credit line", () => {
  for (const s of SERIES.filter((s) => s.country === "US")) {
    assert.match(s.licence, /^Public domain.*https:\/\/catalog\.data\.gov\/dataset\/consumer-price-index-cpi/);
    assert.match(s.licence, /own terms page refuses programs.* Terms of the data service: (unread|read by the site's owner on \d{4}-\d\d-\d\d|unread; the site's owner accepted on \d{4}-\d\d-\d\d to go out without that)\.$/);
    assert.match(s.credit, /^Source: U\.S\. Bureau of Labor Statistics\..*not known/);
  }
});
test("the three items' series: identifiers, units and digits", () => {
  const of = (id: string) => { const s = SERIES.find((s) => s.id === id)!; return [s.source_id, s.unit, s.decimals, s.fetch]; };
  assert.deepEqual(of("us.bls.ap.milk"), ["APU0000709112", "USD per gallon", 3, { via: "bls", seriesId: "APU0000709112" }]);
  assert.deepEqual(of("us.bls.ap.bread"), ["APU0000702111", "USD per pound", 3, { via: "bls", seriesId: "APU0000702111" }]);
  assert.deepEqual(of("us.bls.ap.petrol"), ["APU000074714", "USD per gallon", 3, { via: "bls", seriesId: "APU000074714" }]);
  assert.deepEqual(of("jp.rps.tokyo.milk"), ["00200571 / city table / item 1303 / area 13100", "JPY per carton of 1,000 mL, tax included", 0, { via: "estat-rps", itemCode: "1303" }]);
  assert.deepEqual(of("jp.rps.tokyo.bread"), ["00200571 / city table / item 1021 / area 13100", "JPY per kilogram, tax included", 0, { via: "estat-rps", itemCode: "1021" }]);
  assert.deepEqual(of("jp.rps.tokyo.petrol"), ["00200571 / city table / item 7301 / area 13100", "JPY per litre, tax included", 0, { via: "estat-rps", itemCode: "7301" }]);
  for (const s of SERIES) assert.match(s.source_url, /^https:/);
});
test("the rate carries the bank's credit sentence word for word", () => {
  const rate = SERIES.find((s) => s.id === "jp.boj.usdjpy")!;
  assert.equal(rate.credit, 'This service uses the API provided by the "Bank of Japan Time-Series Data Search." The Bank of Japan does not guarantee the content of the service.');
  assert.deepEqual([rate.unit, rate.decimals, rate.source_id], ["JPY per USD", 2, "FM08 / FXERM07"]);
});
// --- build.json ----------------------------------------------------------------

const build = () => ({
  contract: 1, data_changed_at: TIME, changed: [us.id],
  revised: [{ series: us.id, month: "2024-03", from: 2.992 as number | null, to: 3.001 as number | null }],
  checks: { schema: "pass", range: "pass", no_month_lost: "pass" }, no_answer: [] as unknown[],
});
const buildErrors = (f: unknown) => validateBuild(f).join("\n");
const badBuild = (change: (f: any) => void) => buildErrors(changed(build(), change));

test("an office that gave no answer is named with its first day", () => {
  assert.equal(badBuild((f) => { f.no_answer = [{ source: "An office", since: "2026-12-31" }]; }), "");
  assert.match(badBuild((f) => { f.no_answer = [{ source: "An office" }]; }), /^no_answer\[0\]\.since: missing$/m);
});
test("a well-formed build file has no errors", () => assert.deepEqual(validateBuild(build()), []));
test("a build file with nothing revised is well-formed", () => assert.deepEqual(validateBuild({ ...build(), revised: [] }), []));
test("a build file that is not an object", () => assert.match(buildErrors(null), /^file: must be an object$/));
test("a key the build file does not know", () => assert.match(badBuild((f) => { f.host = "x"; }), /^host: unknown key$/m));
test("a build file of another contract", () => assert.match(badBuild((f) => { f.contract = "1"; }), /^contract: must be 1$/m));
test("data_changed_at that is not a time in UTC", () =>
  assert.match(badBuild((f) => { f.data_changed_at = "2026-12-30"; }), /^data_changed_at: must be a time in UTC/m));
for (const check of ["schema", "range", "no_month_lost"]) {
  test(`a build file whose ${check} check did not pass`, () =>
    assert.match(badBuild((f) => { f.checks[check] = "fail"; }), new RegExp(`^checks\\.${check}: must be "pass"`, "m")));
}
test("a check the contract does not know", () => assert.match(badBuild((f) => { f.checks.speed = "pass"; }), /^checks\.speed: unknown key$/m));
test("a check that is left out", () => assert.match(badBuild((f) => { delete f.checks.range; }), /^checks\.range: missing$/m));
test("a changed series listed twice", () => assert.match(badBuild((f) => { f.changed.push(us.id); }), /^changed\[1\]: repeated/m));
test("a changed entry that is not one of our ids", () =>
  assert.match(badBuild((f) => { f.changed[0] = "../x"; f.revised = []; }), /^changed\[0\]: must be one of our ids/m));
test("a revision of a series that is not among the changed", () =>
  assert.match(badBuild((f) => { f.revised[0].series = jp.id; }), /^revised\[0\]\.series: /m));
test("a revision that changes nothing", () => assert.match(badBuild((f) => { f.revised[0].to = f.revised[0].from; }), /^revised\[0\]\.to: /m));
test("a revision's month must be a month", () => assert.match(badBuild((f) => { f.revised[0].month = "2024-3"; }), /^revised\[0\]\.month: /m));
test("a revision's values are numbers or null", () => assert.match(badBuild((f) => { f.revised[0].from = "2.992"; }), /^revised\[0\]\.from: /m));
test("a revision from no value to a value is well-formed", () =>
  assert.deepEqual(validateBuild(changed(build(), (f) => { f.revised[0].from = null; })), []));
test("a key inside a revision that the contract does not know", () =>
  assert.match(badBuild((f) => { f.revised[0].why = "x"; }), /^revised\[0\]\.why: unknown key$/m));

// --- the seed file (contract point 9) ------------------------------------------

// The addresses and digests show the shape only; they name no real file.
const seedFile = (i: number) => ({
  month: month(i),
  url: `https://www.e-stat.go.jp/stat-search/file-download?statInfId=00000000000${i}&fileKind=0`,
  listed: "2019-02-22",
  sha256: "0123456789abcdef".repeat(4),
});
const seed = () => ({
  contract: 1, id: jp.id, source_id: "00200571 / city table / item 1341 / area 13100",
  points: [["2019-01", 215], ["2019-02", 213], ["2019-03", 220]] as unknown[][],
  files: [seedFile(0), seedFile(1), seedFile(2)],
  read_with: "pipeline/seed/read_xls_months.py", read_at: TIME,
  checked_against: "Table 2, two issues: 3 of 3 months agree",
});
const seedErrors = (f: unknown) => validateSeed(f).join("\n");
const badSeed = (change: (f: any) => void) => seedErrors(changed(seed(), change));

test("a well-formed seed has no errors", () => assert.deepEqual(validateSeed(seed()), []));
test("a seed that is not an object", () => assert.match(seedErrors(undefined), /^file: must be an object$/));
test("a key the seed does not know", () => assert.match(badSeed((f) => { f.note = "x"; }), /^note: unknown key$/m));
test("a key the seed lacks", () => assert.match(badSeed((f) => { delete f.checked_against; }), /^checked_against: missing$/m));
test("a seed of another contract", () => assert.match(badSeed((f) => { f.contract = 0; }), /^contract: must be 1$/m));
test("a seed read from another item than the list names", () =>
  assert.match(badSeed((f) => { f.source_id = "00200571 / city table / item 1303 / area 13100"; }), /^source_id: must be ours, "00200571 \/ city table \/ item 1341 \/ area 13100"$/m));
test("a seed that does not say which item it was read from", () => assert.match(badSeed((f) => { delete f.source_id; }), /^source_id: missing$/m));
test("a seed for a series that is not on our list", () =>
  assert.match(badSeed((f) => { f.id = "jp.rps.osaka.eggs"; }), /^id: is not on our list of series$/m));
test("a seeded value outside the range of its series", () =>
  assert.match(badSeed((f) => { f.points[1][1] = 21300; }), /^2019-02: 21300 is outside the range 100 to 1000$/m));
test("a seeded value with more digits than the provider prints", () =>
  assert.match(badSeed((f) => { f.points[1][1] = 213.5; }), /^2019-02: 213\.5 has more digits/m));
test("a seed that skips a month", () => assert.match(badSeed((f) => { f.points.splice(1, 1); f.files.splice(1, 1); }), /^2019-02: missing$/m));
test("a seeded month cannot be preliminary", () =>
  assert.match(badSeed((f) => { f.points[2] = ["2019-03", 220, "p"]; }), /^2019-03: a seeded month cannot be preliminary$/m));
test("a seed may hold a month with no value, even its last", () =>
  assert.deepEqual(validateSeed(changed(seed(), (f) => { f.points[2][1] = null; })), []));
test("a seed names one file for each month", () => assert.match(badSeed((f) => { f.files.pop(); }), /^files: .*files for 2 months, and 3 months/m));
test("one file may hold several months of a seed, and says to which", () => {
  const one = (through: string) => badSeed((f) => { f.files = [{ ...f.files[0], through }]; });
  assert.equal(one("2019-03"), "");
  assert.match(one("2019-02"), /^files: .*files for 2 months, and 3 months/m);
  assert.match(one("March"), /^files\[0\]\.through: must be a month/m);
});
test("a seed's files follow the months of its points", () =>
  assert.match(badSeed((f) => { f.files[1].month = "2019-03"; }), /^files\[1\]\.month: .*2019-02/m));
for (const bad of ["http://www.e-stat.go.jp/x", "file:///etc/passwd", ""]) {
  test(`a seed file's address ${JSON.stringify(bad)} is not https`, () =>
    assert.match(badSeed((f) => { f.files[0].url = bad; }), /^files\[0\]\.url: must be an https address$/m));
}
test("a seed file's listing date must be a date", () =>
  assert.match(badSeed((f) => { f.files[0].listed = "22 February 2019"; }), /^files\[0\]\.listed: /m));
for (const bad of ["0123", "0123456789ABCDEF".repeat(4), 7]) {
  test(`a seed file's SHA-256 written ${JSON.stringify(bad).slice(0, 12)}`, () =>
    assert.match(badSeed((f) => { f.files[0].sha256 = bad; }), /^files\[0\]\.sha256: /m));
}
test("a key inside a seed's file entry that the contract does not know", () =>
  assert.match(badSeed((f) => { f.files[0].size = 1; }), /^files\[0\]\.size: unknown key$/m));
test("read_at that is not a time in UTC", () => assert.match(badSeed((f) => { f.read_at = "2026-12-30"; }), /^read_at: must be a time in UTC/m));
for (const key of ["read_with", "checked_against"]) {
  test(`a seed whose ${key} is empty`, () => assert.match(badSeed((f) => { f[key] = " "; }), new RegExp(`^${key}: must be text`, "m")));
}

// --- sums ----------------------------------------------------------------------

const flat = (n: number, v: number): Point[] => Array.from({ length: n }, (_, i) => [month(i), v]);
test("the last month is the newest one that has a value", () =>
  assert.equal(lastMonth([["2019-01", 1], ["2019-02", 2], ["2019-03", null]]), "2019-02"));
test("the last month of points without any value is an error", () => {
  assert.throws(() => lastMonth([]), /no month with a value/);
  assert.throws(() => lastMonth([["2019-01", null]]), /no month with a value/);
});
test("a null in 2019 is not a value for the mean (held at once)", () =>
  assert.throws(() => mean2019([...flat(5, 2), ["2019-06", null], ...flat(12, 2).slice(6)]), /twelve.*2019-06/));
test("the mean of 2019 leaves other years out (held at once)", () => assert.equal(mean2019([...flat(12, 2), ["2020-01", 100]]), 2));
test("change since 2019 is an error, not null, when 2019 is incomplete (held at once)", () =>
  assert.throws(() => changeSince2019([...flat(11, 2), ["2019-12", null], ["2020-01", null]], "2020-01"), /twelve/));
test("change since 2019 is null for a month the series does not reach (held at once)", () =>
  assert.equal(changeSince2019(flat(12, 2), "2031-01"), null));
