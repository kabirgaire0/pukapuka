// The list of corrections only grows. A made-up history answers in place of git.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCorrections, type Git } from "../../scripts/check-corrections.ts";

const entry = (n: number) => ({ kind: "figure", series: "jp.x", month: "2026-11", from: n, to: n + 1, noticed: "2027-01-01" }), file = (...all: unknown[]) => JSON.stringify({ contract: 1, corrections: all });
/** Versions of the file, the newest first. */
const history = (versions: string[], shallow = "false"): Git => (what, ...rest) => (what === "rev-parse" ? `${shallow}\n` : what === "log" ? versions.map((_, i) => `${i}`.repeat(40)).join("\n") + "\n" : versions[Number(rest[0]![0])]!);
const now = file(entry(1), entry(2), entry(3));

test("a list that only grew passes, the first one too", () => { assert.deepEqual(checkCorrections(now, history([now, file(entry(1), entry(2)), file(entry(1)), file()])), []); assert.deepEqual(checkCorrections(file(), history([file()])), []); });
test("an entry that is gone, changed or moved is found, however long ago it was lost", () => {
  for (const then of [file(entry(1), entry(9)), file(entry(2)), file(entry(1), entry(2), entry(3), entry(4)), file({ ...entry(1), to: null })]) assert.match(checkCorrections(now, history([now, then, file(entry(1))])).join(), /^data\/corrections\.json, as committed in 1111111: its entry \d of \d is gone or changed$/, then);
  assert.equal(checkCorrections(file(), history([file(), file(), file(entry(1))])).length, 1);
});
test("half a history, none, or a file that is no list is no pass", () => {
  assert.match(checkCorrections(now, history([now], "true")).join(), /fetch-depth/); assert.match(checkCorrections(now, history([])).join(), /never committed/);
  for (const bad of ["", "[]", "{}", '{"corrections":{}}']) { assert.equal(checkCorrections(bad, history([now])).length, 1, bad); assert.equal(checkCorrections(now, history([now, bad])).length, 1, bad); }
});
