// What is left of a year's pay (src/tools/takehome-math.ts). Expected figures are the offices' own (pages in takehome-rules.ts),
// or worked out by hand where it says so.
import test from "node:test";
import assert from "node:assert/strict";
import { TABLE } from "./takehome-table.ts";
import { basicDeduction, falls, grade, halves, incomeFromPay, incomeTax, madeGood, nextTen, raise, residentTax, takeHome, taxBase, toYen, yearEndTax, type Who } from "../../src/tools/takehome-math.ts";
import { OFFICES, RULE, RULES, ranOut } from "../../src/tools/takehome-rules.ts";
import { clean, headlineOf, typed, whom } from "../../src/tools/takehome.ts";

const ALL: Omit<Who, "pay">[] = [false, true].flatMap((care) => [0, 1].map((dependants) => ({ care, dependants })));

test("every row of the premium table: grade and the employee's halves", () => {
  assert.equal(TABLE.length, 49); // grade 1 is printed on two lines and is checked below
  for (const [no, standard, from, to, health, withCare, support, pension] of TABLE) for (const monthly of [from, (to ?? 1_500_000) - 1]) {
    assert.equal(grade(monthly).health, standard, `grade ${no} at ${monthly}`);
    const young = halves(monthly, false), older = halves(monthly, true);
    assert.equal(young.health, health); assert.equal(Math.round((older.health + older.care) * 10) / 10, withCare); assert.equal(young.support, support);
    if (pension) assert.equal(young.pension, pension);
  }
  assert.equal(halves(60_000, false).health, 2856.5);
});
test("the pension stops growing at 650,000 yen", () => { assert.equal(halves(664_000, false).pension, 59475); assert.equal(halves(1_200_000, false).pension, 59475); });
test("50 sen are dropped, more is rounded up", () => { assert.equal(toYen(2856.5), 2856); assert.equal(toYen(4826.51), 4827); assert.equal(toYen(66.7), 67); });

test("pay after the salary deduction, from the tax agency's table for 2026", () => {
  for (const [pay, income] of [[740_999, 0], [741_000, 1000], [2_190_999, 1_450_999], [2_191_000, 1_451_000], [2_193_000, 1_453_000], [2_196_000, 1_456_000], [2_200_000, 1_460_000],
    [2_379_999, 1_583_200], [2_580_000, 1_726_000], [6_184_000, 4_507_200], [6_340_000, 4_632_000], [6_523_999, 4_776_000], [6_599_999, 4_836_800], [7_654_321, 5_788_888], [8_970_000, 7_020_000], [20_000_000, 18_050_000]]) assert.equal(incomeFromPay(pay!), income, String(pay));
});
test("the same step in a ward's example", () => assert.equal(incomeFromPay(4_851_736), 3_438_400)); // Nakano; Ota's 3,913,149 -> 2,689,600
test("and in another ward's", () => assert.equal(incomeFromPay(3_913_149), 2_689_600));
test("the basic deduction for 2026", () => { for (const [income, off] of [[4_890_000, 1_040_000], [4_890_001, 670_000], [6_550_000, 670_000], [6_550_001, 620_000], [23_500_000, 620_000]]) assert.equal(basicDeduction(income!), off); });
test("the brackets, with the agency's two examples", () => { assert.equal(incomeTax(7_000_000), 974_000); assert.equal(incomeTax(2_146_000), 117_100); assert.equal(incomeTax(1_950_000), 97_500); assert.equal(incomeTax(18_000_000), 4_404_000); });
test("the agency's year-end example, from income and deductions to the tax", () => {
  assert.equal(taxBase(6_973_000, 4_826_102), 2_146_000); assert.equal(yearEndTax(117_100 - 76_500), 41_400);
});

// The ward pages give the rule and no whole example, so these are by hand:
// 3,438,400 - 700,000 - 430,000 = 2,308,000; 10% = 230,800; the adjustment is max(50,000 - 308,000, 50,000) x 5% = 2,500; flat 5,000.
test("resident tax by hand, above 2 million", () => assert.equal(residentTax(3_438_400, 700_000, 0), 228_300 + 5000));
// 1,460,000 - 330,000 - 430,000 = 700,000; 70,000 - min(50,000, 700,000) x 5% = 67,500; with a dependant: 370,000; 37,000 - 5,000 = 32,000.
test("resident tax by hand, below 2 million", () => { assert.equal(residentTax(1_460_000, 330_000, 0), 72_500); assert.equal(residentTax(1_460_000, 330_000, 1), 37_000); });

test("the parts always make up the pay, and what is left grows with the pay but for the two edges", () => {
  for (const care of [false, true]) for (const dependants of [0, 1]) { for (let pay = 2_000_000; pay <= 20_000_000; pay += 100_000) {
    const r = takeHome({ pay, care, dependants }); assert.equal(r.health + r.pension + r.employment + r.incomeTax + r.residentTax + r.left, pay);
    assert.ok(Object.values(r).every((v) => Number.isInteger(v) && v >= 0)); assert.ok(r.left > pay * 0.5 && r.left < pay * 0.9, `${pay}: ${r.left}`);
  } }
});
test("one whole year by hand: 5,000,000 yen, under 40, nobody else", () => {
  // a month 416,666: grade 410,000. health 20,192.5 -> 20,192 and support 471.5 -> 471, pension 37,515, employment 2,083.33 -> 2,083
  const health = (20_192 + 471) * 12, pension = 37_515 * 12, employment = 2083 * 12, social = health + pension + employment; // 723,132
  // income 3,560,000. tax base 3,560,000 - 723,132 - 1,040,000 = 1,796,000 x 5% = 89,800 x 1.021 = 91,600; resident 2,406,000 -> 240,600 - 2,500 + 5,000
  assert.equal(social, 723_132); assert.deepEqual(takeHome({ pay: 5_000_000, care: false, dependants: 0 }), { health, pension, employment, incomeTax: 91_600, residentTax: 243_100, left: 5_000_000 - social - 91_600 - 243_100 });
});
test("the same as worker1's own sums (research/factcheck/takehome-review.md)", () => {
  for (const [pay, ...left] of [[3_000_000, 2_399_972, 2_454_872, 2_378_500, 2_433_400], [5_000_000, 3_942_168, 3_994_568, 3_908_216, 3_961_316], [6_600_000, 5_081_032, 5_152_832, 5_037_500, 5_109_300], [8_500_000, 6_296_500, 6_407_100, 6_248_488, 6_359_088], [12_000_000, 8_561_796, 8_683_996, 8_498_340, 8_620_540]])
    ALL.forEach((who, i) => assert.equal(takeHome({ ...who, pay: pay! }).left, left[i]));
});
test("the next 10,000 yen is the difference of two full sums, at any pay", () => {
  // by hand at 5,000,000: same grade; employment 2,087 - 2,083 a month = 48; tax base 1,803,000 -> 92,000 (+400); resident base 2,413,000 -> 243,800 (+700)
  assert.deepEqual(nextTen({ pay: 5_000_000, care: false, dependants: 0 }), { health: 0, pension: 0, employment: 48, incomeTax: 400, residentTax: 700, left: 8852, kind: null });
  for (const who of ALL) for (const pay of [2_345_678, 5_090_000, 6_655_555, 19_990_000]) assert.equal(nextTen({ ...who, pay }).left, takeHome({ ...who, pay: pay + 10_000 }).left - takeHome({ ...who, pay }).left);
});
test("what is left falls only where a grade or the basic deduction changes, and always there: 36 and 2 places", () => {
  for (const who of ALL) { const found = falls(who); assert.equal(found.filter(({ kind }) => kind === "grade").length, 36); assert.deepEqual(found.filter(({ kind }) => kind === "basic").map(({ pay }) => pay), [6_650_000, 8_500_000]);
    let n = 0; for (let pay = 2_000_000; pay < 20_000_000; pay += 10_000) { const { left, kind } = nextTen({ ...who, pay }); assert.equal(left < 0, kind !== null, String(pay)); n += left < 0 ? 1 : 0; } assert.equal(n, found.length); }
});
test("a typed pay between the tens: a fall always has its reason, and a reason always a fall", () => {
  for (const who of ALL) for (let pay = 2_000_000; pay < 19_990_000; pay += 1_237) { const { left, kind } = nextTen({ ...who, pay }); assert.equal(left < 0, kind !== null, `${pay} ${left} ${kind}`); }
});
test("the sizes worker1 found", () => { const at = (pay: number, who = ALL[0]!) => nextTen({ ...who, pay }).left; assert.equal(at(6_650_000), -29_648); assert.equal(at(8_500_000), -3248); assert.equal(at(5_090_000), -34_944); assert.equal(at(8_500_000, ALL[3]!), -3348); });
test("the pay at which as much is left again", () => { for (const who of ALL) for (const { pay } of falls(who)) { const again = madeGood({ ...who, pay }), left = (p: number) => takeHome({ ...who, pay: p }).left; assert.ok(again > pay + 10_000 && left(again) >= left(pay) && left(again - 10_000) < left(pay)); } assert.equal(madeGood({ ...ALL[0]!, pay: 6_650_000 }), 6_700_000); });
test("a raise of 1,000,000 yen, cut up: of full sums, nothing below zero, all of it accounted for", () => {
  assert.equal(raise({ ...ALL[0]!, pay: 5_000_000 }, 1_000_000).left, 719_832);
  for (const who of ALL) for (let pay = 2_000_000; pay <= 20_000_000; pay += 10_000) { const got = raise({ ...who, pay }, 1_000_000), all = Object.values(got); assert.ok(all.every((v) => v >= 0), `${pay} ${all}`); assert.equal(all.reduce((a, b) => a + b, 0), 1_000_000); }
});

test("the rules that end are listed, the first one first, and each names its page", () => {
  assert.ok(RULES.length >= 5); assert.deepEqual(RULES.map(({ until }) => until), RULES.map(({ until }) => until).sort());
  for (const { from, until, read, page } of Object.values(RULE)) { for (const day of [from, until, read]) if (day) assert.match(day, /^20\d\d-\d\d-\d\d$/); assert.match(page, /^https:\/\/[\w.-]+\.(?:go|lg|tokyo|or)\.jp\/|^https:\/\/www\.city\.ota\.tokyo\.jp\//); if (until) assert.ok(until > from); }
  assert.ok(OFFICES.every(({ page }) => Object.values(RULE).some((rule) => rule.page === page)));
});
test("on the last day the page counts as usual, on the next it says that a rule has run out", () => {
  const last = RULES[0]!.until, next = new Date(Date.parse(last) + 86_400_000).toISOString().slice(0, 10);
  assert.equal(ranOut(last), false); assert.equal(ranOut(next), true);
  assert.match(whom("en", last), /^Approximate, for 2026/); assert.match(whom("en", next), /^Still by the rules of 2026/); assert.match(whom("ja", next), /2026年の決まりのまま/);
});
test("a pay as people type it", () => { for (const [text, pay] of [["6,655,555", 6_655_555], ["６６５万", 6_650_000], ["665.5万円", 6_655_000], ["¥5 000 000", 5_000_000], ["", null], ["abc", null], ["-5", null], ["1e7", null]] as const) assert.equal(typed(text), pay, text); });
test("an address may hold anything", () => { for (const bad of [{}, { p: "NaN", a: "x", d: "<b>", u: "q" }, { p: "1e99" }, { p: "1" }, { p: null }]) assert.deepEqual(clean(bad), { p: 5_000_000, a: 0, d: 0, u: "y" }); assert.deepEqual(clean({ p: "6655555", a: "1", d: 1, u: "m" }), { p: 6_655_555, a: 1, d: 1, u: "m" }); });
test("the headline leads with a raise of a million, and speaks of the next 10,000 yen only at a fall", () => {
  assert.equal(headlineOf(clean({}), "en"), "Of ¥5,000,000 a year, about *¥3,942,000* is left.\nOf a raise of ¥1,000,000, about ¥720,000 arrives."); assert.equal(headlineOf(clean({}), "ja").replaceAll("|", ""), "年収500万円の手取りは、約*3,942,000円*です。\n年収が100万円増えたら、届くのは約72万円です。");
  assert.match(headlineOf(clean({ p: 6_650_000 }), "en"), /¥10,000 more here leaves about ¥29,600 less\.$/); assert.match(headlineOf(clean({ p: 5_090_000, u: "m" }), "ja"), /月に平均で[\s\S]*34,900円減ります。$/);
});
