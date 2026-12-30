// What a person must read before the first release. The release check looks for one word in the registry;
// these tests hold the check and our own list together. The check's other rules: tests/site/guards.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SERIES } from "../../pipeline/series-list.ts";
import { checkRelease } from "../../scripts/check-release.ts";

const row = (notes?: unknown) => ({ series: [{ id: "a", licence: "x", credit: "x", notes }] });

test("a note that says something is unread stops the release, and names the row", () => {
  assert.deepEqual(checkRelease(row("A claim on the page. Unread: https://example.org/")), ["a: notes: says that something is unread"]);
});
test("other notes, or none, stop nothing", () => { for (const notes of ["", "Read on 2026-12-30.", undefined]) assert.deepEqual(checkRelease(row(notes)), []); });
test("the petrol subsidy rests on two pages that were read, and says who read them", () => {
  const { notes } = SERIES.find(({ id }) => id === "jp.rps.tokyo.petrol")!;
  for (const words of [/read by a session on 2026-12-31/, /https:\/\/report\.jbaudit\.go\.jp\//, /https:\/\/www\.kantei\.go\.jp\//]) assert.match(notes, words);
});
test("only the terms of the US data service can hold the release, and they do until the owner's answer stands there", () => {
  const us = SERIES.filter(({ fetch }) => fetch.via === "bls"), open = us.filter(({ licence }) => licence.endsWith("Terms of the data service: unread."));
  assert.ok(open.length === 0 || open.length === us.length);
  const held = checkRelease({ series: SERIES });
  assert.equal(held.length, open.length);
  for (const one of held) assert.match(one, /^us\.bls\.ap\./);
});
