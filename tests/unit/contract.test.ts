// Task T1 of coordination/plans/2026-12-30-spikes-and-first-slice.md.
// Part 1 holds the plan's twelve tests of Step 1, unchanged.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Point } from "../../pipeline/contract.ts";
import { SERIES } from "../../pipeline/series-list.ts";
import { validateSeries } from "../../pipeline/validate.ts";
import { changeSince2019, mean2019 } from "../../pipeline/derive.ts";

// ---------------------------------------------------------------------------
// Part 1: the plan's twelve tests
// ---------------------------------------------------------------------------

const def = SERIES.find((s) => s.id === "us.bls.ap.eggs")!;
const month = (i: number) => `${2019 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
const file = (values: (number | null)[]) => ({
  contract: 1, id: def.id, unit: def.unit, frequency: "M",
  points: values.map((v, i) => [month(i), v]) as unknown[][],
  source: def.source, source_id: def.source_id,
  period: { first: "2019-01", last: month(values.length - 1) },
  fetched_at: "2026-12-30T01:00:00Z", pipeline: "pipeline/sources/bls.ts",
});
const errors = (f: unknown) => validateSeries(f, def).join("\n");

test("a well-formed series has no errors", () => assert.deepEqual(validateSeries(file([1.5, 1.6, 1.7]), def), []));
test("a value outside the range", () => assert.match(errors(file([1.5, 99])), /2019-02.*range/));
test("text in a value cell", () => { const f = file([1.5, 1.6]); f.points[1][1] = "1.6"; assert.match(errors(f), /2019-02.*number/); });
test("a skipped month", () => { const f = file([1.5, 1.6, 1.7]); f.points.splice(1, 1); assert.match(errors(f), /2019-02.*missing/); });
test("a key the contract does not know", () => assert.match(errors({ ...file([1.5]), label: "<script>" }), /label.*unknown/));
test("a series cannot end on null", () => assert.match(errors(file([1.5, null])), /2019-02.*end/));
test("the mark p needs a value", () => { const f = file([1.5, 1.6]); f.points[0] = ["2019-01", null, "p"]; assert.match(errors(f), /2019-01.*mark/); });
test("not starting at 2019-01", () => { const f = file([1.5, 1.6]); f.points.shift(); assert.match(errors(f), /2019-01/); });

const flat = (n: number, v: number): Point[] => Array.from({ length: n }, (_, i) => [month(i), v]);
test("mean of 2019 needs twelve values", () => { assert.equal(mean2019(flat(12, 2)), 2); assert.throws(() => mean2019(flat(11, 2)), /twelve/); });
test("change since 2019", () => assert.equal(changeSince2019([...flat(12, 2), ["2020-01", 3]], "2020-01"), 50));
test("change is null where the month has no value", () => assert.equal(changeSince2019([...flat(12, 2), ["2020-01", null], ["2020-02", 3]], "2020-01"), null));
