// The take-home tool rests on rates that hold until a day. Somebody must hear of it before that day, not after.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRules } from "../../scripts/check-rules.ts";

const rule = (until: unknown, id = "health", page = "https://example.org/rates") => ({ id, until, page });
test("a rule is reported from thirty days before its last day, and after it as run out", () => {
  const on = (day: string) => checkRules([rule("2027-02-28"), rule("2027-12-31", "basic")], day);
  assert.deepEqual(on("2027-01-28"), []);
  assert.deepEqual(on("2027-01-29"), ["health: holds until 2027-02-28, 30 days more; look for the new rule on https://example.org/rates"]);
  assert.match(on("2027-02-28").join(), /^health: holds until 2027-02-28, 0 days more/);
  assert.match(on("2027-03-01").join(), /^health: has run out on 2027-02-28/);
  assert.equal(on("2027-12-31").length, 2);
});
test("a list that is empty or cannot be read is a finding, never silence", () => {
  for (const bad of [undefined, null, {}, [], [null], [{}], [rule("soon")], [rule("2027-02-30")], [rule("2027-2-28")], [rule(undefined)], [rule("2027-02-28", "")], [rule("2027-02-28", "health", "")]]) assert.equal(checkRules(bad, "2026-12-31").length, 1, JSON.stringify(bad));
});
