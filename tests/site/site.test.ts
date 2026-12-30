// With an address the site is open to search engines, but not under the host's own second address.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { headersFor } from "../../src/lib/site.ts";

const plain = readFileSync("public/_headers", "utf8"), HIDDEN = "\nhttps://:version.:subdomain.workers.dev/*\n  X-Robots-Tag: noindex\n";
test("without an address the headers stay as they are: hidden everywhere", () => { assert.match(plain, /^\/\*\n(?:  .+\n)*  X-Robots-Tag: noindex, nofollow\n/); assert.equal(headersFor(plain, undefined), plain); });
test("with an address only the host's own address stays hidden, and no other line changes", () =>
  assert.equal(headersFor(plain, "https://example.com"), plain.replace("  X-Robots-Tag: noindex, nofollow\n", "") + HIDDEN));
test("a site whose own address is the host's is not hidden", () => assert.doesNotMatch(headersFor(plain, ["https://prices.example", "workers", "dev"].join(".")), /X-Robots-Tag/));
test("a header file without the line stops the build: something else may hide the site", () => {
  for (const text of ["/*\n  Referrer-Policy: no-referrer\n", plain.replace("noindex, nofollow", "none"), plain + "\n/en/*\n  X-Robots-Tag: noindex\n"]) assert.throws(() => headersFor(text, "https://example.com"), /X-Robots-Tag/);
});
