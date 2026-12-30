// The 21 things, the index file and the spending file: what is hand-written in them, and the sums. The prices of
// November 2026 were worked out by other code (the prototype's, spikes/R-more-items/build.py) from the same tables.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { RegistryFile, ThingFile } from "../../pipeline/contract.ts";
import { SERIES } from "../../pipeline/series-list.ts";
import { SPENDING } from "../../pipeline/spending.ts";
import { THINGS, thingFile } from "../../pipeline/thing-list.ts";
import { validateCorrections, validateCpi, validateSpending, validateThing } from "../../pipeline/validate.ts";
import { cpiFile } from "../../pipeline/cpi-list.ts";

const thing = (id: string) => THINGS.find((one) => one.id === id)!;
const NOVEMBER: Record<string, [published: number, yen: number, dollars: number, shown: number]> = {
  eggs: [324, 388.8, 2.301, 2.301], milk: [260, 260, 4.187, 1.1061], bread: [574, 287, 1.875, 2.0668], petrol: [172, 172, 3.948, 1.043],
  rice: [3421, 684.2, 1, 2.2046], spaghetti: [690, 345, 1, 1.1023], flour: [381, 381, 1, 2.2046], butter: [618, 618, 1, 0.44092], cheese: [263, 526, 1, 0.44092],
  sugar: [286, 286, 1, 2.2046], chicken: [167, 835, 1, 1.1023], beef: [423, 846, 1, 0.44092], bacon: [285, 570, 1, 0.44092], coffee: [331, 662, 1, 0.44092],
  chips: [214, 214, 1, 0.22046], beer: [1098, 183, 1, 0.73968], bananas: [364, 364, 1, 2.2046], potatoes: [476, 476, 1, 2.2046], tomatoes: [1063, 1063, 1, 2.2046],
  electricity: [15775, 392.41, 0.19, 1.9], gas: [6840, 466.86, 1.5, 1.4217],
};
const files = (points: Record<string, [string, number | null][]>) => Object.entries(points).map(([id, p]) => ({ id, points: p })) as any[];
const eventsOf = (id: string) => SERIES.find((one) => one.id === id)!.events;

test("twenty-one things, each with its own two series", () => {
  assert.deepEqual(THINGS.map(({ id }) => id).sort(), Object.keys(NOVEMBER).sort());
  for (const { id, JP, US } of THINGS) {
    assert.deepEqual([JP.series, US.series], [`jp.rps.tokyo.${id}`, `us.bls.ap.${id}`]);
    for (const { series } of [JP, US]) assert.ok(SERIES.some((one) => one.id === series), series);
  }
});
for (const [id, [published, yen, dollars, shown]] of Object.entries(NOVEMBER)) {
  test(`${id}: a published figure becomes the price of the amount`, () => {
    const def = thing(id), file = thingFile(def, files({ [def.JP.series]: [["2026-11", published]], [def.US.series]: [["2026-11", dollars]] }), eventsOf(def.JP.series));
    assert.deepEqual([file.JP.prices, file.US.prices], [[["2026-11", yen]], [["2026-11", shown]]]);
  });
}
test("electricity: the bill was for 441 kWh until 2024-12 and is for 402 kWh from 2025-01", () => {
  const def = thing("electricity");
  const { JP } = thingFile(def, files({ [def.JP.series]: [["2024-12", 4410], ["2025-01", 4020]], [def.US.series]: [["2024-12", 0.2]] }), []);
  assert.deepEqual(JP.prices, [["2024-12", 100], ["2025-01", 100]]);
});
test("a month without a figure stays without one, and a preliminary one keeps its mark", () => {
  const def = thing("rice");
  const { US } = thingFile(def, [{ id: def.JP.series, points: [] }, { id: def.US.series, points: [["2019-01", null], ["2019-02", 1, "p"]] }] as any[], []);
  assert.deepEqual(US.prices, [["2019-01", null], ["2019-02", 2.2046, "p"]]);
});
test("what is really different is called poor, and its note says so in both languages", () => {
  const poor = THINGS.filter(({ match }) => match === "poor");
  assert.deepEqual(poor.map(({ id }) => id).sort(), ["beef", "beer", "chicken"]);
  for (const { note } of poor) { assert.match(note.en, /^Poor match: /); assert.match(note.ja, /^比較は不正確：/); }
});
test("eggs are priced for twelve, and Japanese pages show ten", () => assert.deepEqual([thing("eggs").share, thing("eggs").amount], [{ en: [1, 1], ja: [10, 12] }, { en: "a dozen", ja: "10個" }]));

// --- the events: what the survey, the law and the state changed ------------------------

test("the survey's changes of an item, by month", () => {
  const changes = Object.fromEntries(THINGS.map(({ id, JP }) => [id, eventsOf(JP.series).filter(({ kind }) => kind === "definition").map(({ month }) => month)] as const).filter(([, months]) => months.length > 0));
  assert.deepEqual(changes, { spaghetti: ["2025-10"], cheese: ["2022-09"], coffee: ["2021-10", "2022-04", "2023-09", "2026-05"], chips: ["2025-08"], bananas: ["2020-01", "2026-07"], electricity: ["2025-01"] });
});
test("milk's new words are kept in the registry and marked on no page", () => {
  const def = thing("milk");
  assert.deepEqual(eventsOf(def.JP.series).map(({ kind }) => kind), ["wording", "tax"]);
  assert.deepEqual(thingFile(def, files({ [def.JP.series]: [], [def.US.series]: [] }), eventsOf(def.JP.series)).marks.map(({ kind }) => kind), ["tax"]);
});
test("the discounts on electricity and gas: seven periods, the same for both", () => {
  const months = (id: string) => eventsOf(`jp.rps.tokyo.${id}`).filter(({ kind }) => kind === "support").map(({ month, until }) => [month, until]);
  assert.deepEqual(months("electricity"), [["2023-02", "2024-06"], ["2024-09", "2024-11"], ["2025-02", "2025-04"], ["2025-08", "2025-10"], ["2026-02", "2026-04"], ["2026-08", "2026-10"], ["2027-01", "2027-03"]]);
  assert.deepEqual(months("gas"), months("electricity"));
});
test("each discount names a page that a session has read; the ministry's announcements are pointers, and the note says that nobody opened them", () => {
  for (const id of ["electricity", "gas"]) {
    const { events, notes } = SERIES.find((one) => one.id === `jp.rps.tokyo.${id}`)!;
    for (const { source } of events.filter(({ kind }) => kind === "support")) assert.match(source, /^https:\/\/(www5\.cao|www\.cao|www\.kantei)\.go\.jp\//);
    assert.match(notes, /read by a session on 2026-12-31.*not opened.*https:\/\/www\.meti\.go\.jp\//);
  }
});
test("the tax on food changes for the foods and for nothing else", () => {
  const taxed = THINGS.filter(({ JP }) => eventsOf(JP.series).some(({ kind, month }) => kind === "tax" && month === "2027-04")).map(({ id }) => id);
  assert.deepEqual(THINGS.map(({ id }) => id).filter((id) => !taxed.includes(id)).sort(), ["beer", "electricity", "gas", "petrol"]);
});

// --- the validators --------------------------------------------------------------------

const eggs = thing("eggs");
const registry = { contract: 1, series: [eggs.JP.series, eggs.US.series].map((id) => { const { fetch: _f, known: _k, first: _s, ...hand } = SERIES.find((one) => one.id === id)!; return { ...hand, first_period: "2019-01", last_period: "2019-02", released: null, first_seen: "2026-12-30T00:00:00Z", fetched_at: "2026-12-30T00:00:00Z" }; }) } as RegistryFile;
const good = (): ThingFile => thingFile(eggs, files({ [eggs.JP.series]: [["2019-01", 215], ["2019-02", 220]], [eggs.US.series]: [["2019-01", 1.55], ["2019-02", 1.6]] }), eventsOf(eggs.JP.series));
const errors = (change: (file: any) => void) => { const file = structuredClone(good()); change(file); return validateThing(file, registry).join("\n"); };

test("a thing made by the run is a good one", () => assert.equal(errors(() => {}), ""));
for (const [what, change, says] of [
  ["a price far outside its series' range", (f) => { f.JP.prices[1][1] = 9999; }, /JP\.prices: 2019-02: .*range/],
  ["a month left out", (f) => { f.JP.prices.shift(); }, /JP\.prices: 2019-01: missing/],
  ["a list that ends too early", (f) => { f.US.prices.pop(); }, /US\.prices: must end at 2019-02/],
  ["the other country's series", (f) => { f.JP.series = eggs.US.series; }, /JP\.series: is a series of another country/],
  ["a factor of nothing", (f) => { f.JP.to_amount[0].factor = 0; }, /JP\.to_amount\[0\]\.factor/],
  ["a factor that begins late", (f) => { f.JP.to_amount[0].from = "2020-01"; }, /JP\.to_amount: must begin at 2019-01/],
  ["a match of our own invention", (f) => { f.match = "ok"; }, /match: must be/],
  ["marks that are not the series'", (f) => { f.marks = []; }, /marks: must be the events/],
  ["a price with too many digits", (f) => { f.JP.prices[0][1] = 258.123; }, /JP\.prices: 2019-01: .*5 digits/],
  ["a key we do not know", (f) => { f.x = 1; }, /x: unknown key/],
] as [string, (file: any) => void, RegExp][]) test(`refused: ${what}`, () => assert.match(errors(change), says));

test("a thing is not checked against a registry that is itself malformed", () => {
  const broken = structuredClone(registry); broken.series[0]!.range = [12, 0.5];
  assert.match(validateThing(good(), broken).join("\n"), /^registry: /m);
});

const ids = SERIES.map(({ id }) => id);
test("the index file: every series is on our list, the groups stand in order", () => {
  assert.deepEqual(validateCpi(cpiFile(), ids), []);
  assert.match(validateCpi(cpiFile(), ids.filter((id) => id !== "jp.cpi.food")).join(), /groups\[0\]\.series: is not in the registry/);
  assert.match(validateCpi({ ...cpiFile(), groups: cpiFile().groups.toReversed() }, ids).join(), /groups: must be the ten groups, in order/);
});
test("the spending file: the ten groups make the total, within a rounding", () => {
  assert.deepEqual(validateSpending(SPENDING), []);
  const wrong = structuredClone(SPENDING); wrong.alone.groups.food += 100;
  assert.match(validateSpending(wrong).join(), /alone\.total: /);
  assert.deepEqual([SPENDING.two_or_more.total, SPENDING.alone.total, SPENDING.alone.groups.education], [314_001, 173_042, 37]);
});

const list = (...corrections: unknown[]) => validateCorrections({ contract: 1, corrections }).join("\n");
const figure = { kind: "figure", series: "us.bls.ap.eggs", month: "2024-03", from: 2.9, to: 3, noticed: "2027-02-19" };
const base = { kind: "base", series: "jp.cpi.all", from: "2025 = 100", to: "2030 = 100", noticed: "2031-08-20" };
test("the list of corrections: figures, withdrawn figures and new bases", () => assert.equal(list(figure, { ...figure, to: null }, base), ""));
for (const [what, entry, says] of [
  ["a figure that did not change", { ...figure, to: 2.9 }, /corrections\[0\]\.to: must differ/],
  ["a month that had no figure", { ...figure, from: null }, /corrections\[0\]\.from: /],
  ["a base that is none", { ...base, to: "new" }, /corrections\[0\]\.to: /],
  ["a month in the entry of a base", { ...base, month: "2024-03" }, /corrections\[0\]\.month: unknown key/],
  ["another kind", { ...figure, kind: "typo" }, /corrections\[0\]\.kind: /],
] as const) test(`refused in the list of corrections: ${what}`, () => assert.match(list(entry), says));
test("the list of corrections stands in order of time", () => assert.match(list(base, figure), /corrections\[1\]\.noticed: must not lie before/));

test("no thing says that US prices leave sales tax out: no page that we could read confirms it", () => {
  for (const thing of THINGS) assert.doesNotMatch(JSON.stringify(thing), /sales tax|売上税/, thing.id);
});
