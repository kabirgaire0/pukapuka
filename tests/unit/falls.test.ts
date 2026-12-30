// A headline on a fall of more than 5% also says where the price stands against 2019, or a fall from a very high price
// reads as "cheap". Checked on the stored months, and on a made-up December 2026 where the month a year before is near
// rice's peak but not the peak.
import { test } from "node:test";
import assert from "node:assert/strict";
import { book } from "../../src/lib/book.ts";
import { load } from "../../src/lib/load.ts";
import { textOf } from "../../src/lib/nodes.ts";
import type { Site } from "../../src/lib/site-data.ts";
import { LANGS } from "../../src/lib/words.ts";
import { headline } from "../../src/views/home.ts";
import { FIRST_REPORT, report } from "../../src/views/report.ts";

const { site, index } = load(), AGAINST = { en: /\d% (above|below) 2019|back at its price in 2019/, ja: /2019年(より\d+%(高い|安い)|と同じ水準)/ };

test("every report's text says so for a fall of more than 5%, and for no smaller one but a fall from a peak", () => {
  for (const lang of LANGS) {
    const b = book(site, lang); let told = 0;
    b.months.forEach((month, m) => {
      if (month < FIRST_REPORT) return;
      const { low } = b.ends(m, 12), due = b.same(low.id, m, "2019") && (low.by < -5 || b.fromPeak(low.id, m, 12));
      assert.equal(AGAINST[lang].test(report(b, index, m).said), due, `${lang} ${month}: ${report(b, index, m).said}`); if (due) told++;
    });
    assert.ok(told > 0);
  }
});
test("a thing whose survey item changed since 2019, a small fall and a view since 2019 get no such words", () => {
  const b = book(site, "en"), m = b.last;
  for (const id of b.ids) {
    assert.equal(b.standing(id, m, "2019"), "");
    if (!b.same(id, m, "2019")) assert.equal(b.standing(id, m, 12), "", id);
    if (b.change(id, m, 12)! >= -5 && !b.fromPeak(id, m, 12)) assert.equal(b.standing(id, m, 12), "", id);
  }
});
test("a December in which rice is compared with a month near its peak still says how it stands against 2019", () => {
  const november = site.months.indexOf("2026-11"), at = <T>(list: T[], next: T): T[] => [...list.slice(0, november + 1), next];
  const things = Object.fromEntries(Object.entries(site.things).map(([id, one]) => {
    const now = one.JP[november]!, before = one.JP[november - 11]!;
    return [id, { ...one, JP: at(one.JP, id === "rice" ? before * 0.63 : now), US: at(one.US, one.US[november]!) }];
  }));
  const december: Site = { ...site, months: at(site.months, "2026-12"), things, rate: at(site.rate, site.rate[november]!) };
  for (const [lang, words] of [["en", /Rice is down 37%, still 4\d% above 2019\.$/], ["ja", /お米は37%値下がり、それでも2019年より4\d%高い。$/]] as const) {
    const b = book(december, lang); assert.equal(b.fromPeak("rice", b.last, 12), false); assert.match(textOf(headline(b, 12)), words);
  }
});
