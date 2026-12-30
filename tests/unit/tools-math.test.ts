// The sums behind the four tools (src/tools/math.ts): each is checked against a second way of working it out, and against its edges.
import assert from "node:assert/strict";
import { test } from "node:test";
import { loan, monthlyPlan, ownInflation, savingsLater, type Prices } from "../../src/tools/math.ts";

const near = (a: number, b: number, what = "") => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)), `${what}: ${a} is not ${b}`);
/** The same function without its types: a visitor or a file can send what they forbid. */
const loose = (sum: (...values: never[]) => unknown) => sum as (...values: unknown[]) => unknown;
const refuses = (what: string, sum: () => unknown) => assert.throws(sum, RangeError, what);

// ---- 1. My own inflation
const months = (from: string, n: number): string[] => Array.from({ length: n }, (_, i) => { const at = Number(from.slice(0, 4)) * 12 + Number(from.slice(5)) - 1 + i; return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`; });
const YEAR = months("2024-01", 25); // to 2026-01
const SERIES: { eggs: Prices; milk: Prices; power: Prices } = { eggs: YEAR.map((m, i) => [m, 200 + 5 * i]), milk: YEAR.map((m, i) => [m, 250 - i]), power: YEAR.map((m, i) => [m, 100 + 10 * Math.sin(i)]) };
const at = (id: string, m: string): number => SERIES[id as keyof typeof SERIES].find(([month]) => month === m)![1]!;

test("own inflation equals the bill of a real basket: things bought now, priced in every month", () => {
  const spent = { eggs: 1600, milk: 4520, power: 9000 }, r = ownInflation(spent, SERIES, "2024-01", "2026-01");
  const things = Object.fromEntries(Object.entries(spent).map(([id, yen]) => [id, yen / at(id, "2026-01")])); // how many of each
  const bill = (m: string) => Object.entries(things).reduce((sum, [id, n]) => sum + n * at(id, m), 0);
  near(r.costNow, 15120); near(r.costThen, bill("2024-01")); near(r.total, (bill("2026-01") / bill("2024-01") - 1) * 100);
  assert.deepEqual(r.months.map(({ month }) => month), YEAR); assert.equal(r.months[0]!.index, 100); assert.equal(r.months[0]!.change, null);
  r.months.forEach(({ month, index, change }, i) => { near(index!, (bill(month) / bill("2024-01")) * 100, month); if (i) near(change!, (bill(month) / bill(YEAR[i - 1]!) - 1) * 100, month); });
  near(r.months.slice(1).reduce((all, { change }) => all * (1 + change! / 100), 1), 1 + r.total / 100, "the months multiply up to the whole");
  near((1 + r.perYear! / 100) ** 2, 1 + r.total / 100, "two years"); near(r.parts.reduce((sum, { points }) => sum + points, 0), r.total, "the parts add up");
  for (const { id, change } of r.parts) near(change, (at(id, "2026-01") / at(id, "2024-01") - 1) * 100, id);
});
test("spending that is true for the first month gives the weighted mean of the changes", () => {
  const spent = { eggs: 30, milk: 70 }, r = ownInflation(spent, SERIES, "2024-01", "2026-01", "2024-01");
  near(r.total, 0.3 * (320 / 200 - 1) * 100 + 0.7 * (226 / 250 - 1) * 100); near(r.costThen, 100);
  const base = ownInflation(spent, SERIES, "2024-01", "2026-01", "2025-01"); assert.ok(base.total < r.total && base.total > ownInflation(spent, SERIES, "2024-01", "2026-01").total);
});
test("own inflation: one thing alone, the size of the spending, and a thing not bought", () => {
  near(ownInflation({ eggs: 7 }, SERIES, "2024-01", "2025-01").total, (260 / 200 - 1) * 100);
  const yen = ownInflation({ eggs: 20000, milk: 30000 }, SERIES, "2024-01", "2026-01"), man = ownInflation({ eggs: 2, milk: 3, power: 0 }, SERIES, "2024-01", "2026-01");
  near(yen.total, man.total); near(yen.costThen, man.costThen * 10000); assert.deepEqual(man.parts.map(({ id }) => id), ["eggs", "milk"]);
});
test("own inflation: a missing price is a gap, not a guess, and at either end an error", () => {
  const gap: Record<string, Prices> = { ...SERIES, milk: SERIES.milk.map(([m, p]) => [m, m === "2024-05" ? null : p] as const).filter(([m]) => m !== "2024-08") };
  const r = ownInflation({ eggs: 1, milk: 1 }, gap, "2024-01", "2026-01"), of = (m: string) => r.months.find(({ month }) => month === m)!;
  assert.deepEqual([of("2024-05").index, of("2024-05").change, of("2024-06").change, of("2024-08").index], [null, null, null, null]); assert.ok(of("2024-06").index! > 0);
  assert.equal(r.months.length, 25); near(r.total, ownInflation({ eggs: 1, milk: 1 }, SERIES, "2024-01", "2026-01").total);
  refuses("the last month is missing", () => ownInflation({ milk: 1 }, gap, "2024-01", "2024-05")); refuses("the first", () => ownInflation({ milk: 1 }, gap, "2024-08", "2025-01"));
});
test("own inflation: less than a year has no yearly figure, and nonsense is refused", () => {
  assert.equal(ownInflation({ eggs: 1 }, SERIES, "2025-06", "2026-01").perYear, null); near(ownInflation({ eggs: 1 }, SERIES, "2025-01", "2026-01").perYear!, (320 / 260 - 1) * 100);
  for (const spent of [{}, { eggs: 0 }, { eggs: -1, milk: 2 }, { eggs: NaN }, { eggs: "5" }, { gold: 5 }, { toString: 5 }]) refuses(JSON.stringify(spent), () => loose(ownInflation)(spent, SERIES, "2024-01", "2026-01"));
  for (const price of [0, -5, NaN]) refuses(`a price of ${price}`, () => ownInflation({ eggs: 1 }, { eggs: SERIES.eggs.map(([m, p]) => [m, m === "2024-07" ? price : p]) }, "2024-01", "2026-01"));
  for (const [from, to] of [["2025-01", "2025-01"], ["2026-01", "2024-01"], ["2023-01", "2026-01"], ["2024", "2026-01"], ["2024-13", "2026-01"]] as [string, string][]) refuses(`${from} ${to}`, () => ownInflation({ eggs: 1 }, SERIES, from, to));
});

// ---- 2. What my savings will buy
test("savings: the closed form equals a walk through the years", () => {
  for (const [interest, inflation] of [[0.2, 2], [3, 1], [0, 0], [0, 3], [1, 1], [0.5, -1], [-0.1, 2]] as [number, number][]) {
    const { rows, sum, buys } = savingsLater(1_000_000, interest, inflation, 30); let have = 1_000_000, price = 1;
    for (const row of rows) { near(row.sum, have); near(row.buys, have / price); have += (have * interest) / 100; price += (price * inflation) / 100; }
    assert.deepEqual(rows.map(({ year }) => year), Array.from({ length: 31 }, (_, i) => i)); assert.deepEqual([sum, buys], [rows.at(-1)!.sum, rows.at(-1)!.buys]);
  }
});
test("savings: known cases and edges", () => {
  near(savingsLater(100, 0, 2, 10).buys, 82.03482998751557); near(savingsLater(100, 1.5, 1.5, 20).buys, 100, "interest equal to inflation keeps what it buys");
  const less = savingsLater(100, 1, 3, 1); assert.ok(less.sum > 100 && less.buys < 100); assert.equal(less.rows.length, 2);
  near(savingsLater(100, 1, 3, 9).buys * 10000, savingsLater(1_000_000, 1, 3, 9).buys); assert.equal(savingsLater(0, 1, 3, 5).buys, 0);
  for (const wrong of [[-1, 1, 1, 1], [1, -100, 1, 1], [1, 1, -100, 1], [1, 1, 1, 0], [1, 1, 1, 1.5], [1, 1, 1, 101], [NaN, 1, 1, 1], ["1", 1, 1, 1], [1, Infinity, 1, 1], [1, 101, 1, 1]]) refuses(String(wrong), () => loose(savingsLater)(...wrong));
});

// ---- 3. Something each month
/** The sum of a row of equal payments at the end of each month, by the formula for a geometric row. */
const byFormula = (each: number, start: number, year: number, rate: number) => { const n = year * 12, i = (1 + rate / 100) ** (1 / 12) - 1; return start * (1 + rate / 100) ** year + (i === 0 ? each * n : (each * ((1 + i) ** n - 1)) / i); };
test("a monthly plan equals the formula, in every year and course", () => {
  for (const [each, start, back, spread, inflation] of [[30000, 100000, 4, 2, 2], [3, 0, 0, 0, 0], [10000, 0, 1, 3, 2], [0, 500, 5, 5, 1], [33333, 1, 3, 0, -1]] as [number, number, number, number, number][]) {
    const { rows, returns } = monthlyPlan(each, start, 30, back, spread, inflation); assert.deepEqual(returns, { low: back - spread, middle: back, high: back + spread }); assert.equal(rows.length, 31);
    for (const row of rows) {
      near(row.paidIn, start + each * 12 * row.year);
      for (const course of ["low", "middle", "high"] as const) { near(row[course].worth, byFormula(each, start, row.year, returns[course]), `${course} ${row.year}`); near(row[course].today, row[course].worth / (1 + inflation / 100) ** row.year); }
    }
  }
});
test("a monthly plan: what was paid in, in today's money, falls behind with inflation", () => {
  const { rows } = monthlyPlan(100, 0, 2, 0, 0, 5), by = Array.from({ length: 24 }, (_, i) => 100 / 1.05 ** ((i + 1) / 12)).reduce((a, b) => a + b, 0);
  near(rows[2]!.paidInToday, by); assert.ok(rows[2]!.paidInToday > rows[2]!.middle.today, "each payment is counted in the money of its own month");
  near(monthlyPlan(100, 50, 3, 1, 1, 0).rows[3]!.paidInToday, 3650);
});
test("a monthly plan whose return equals inflation is worth what was paid in", () => { const { rows } = monthlyPlan(100, 1000, 20, 2, 1, 2); for (const row of rows) { near(row.middle.today, row.paidInToday); assert.ok(row.low.today <= row.middle.today && row.middle.today <= row.high.today); } });
test("a monthly plan: 万円, one year, and nonsense", () => {
  near(monthlyPlan(3, 10, 20, 4, 2, 2).rows[20]!.low.today * 10000, monthlyPlan(30000, 100000, 20, 4, 2, 2).rows[20]!.low.today); assert.equal(monthlyPlan(1, 0, 1, 3, 1, 1).rows.length, 2);
  for (const wrong of [[-1, 0, 1, 1, 1, 1], [1, -1, 1, 1, 1, 1], [1, 0, 0, 1, 1, 1], [1, 0, 1, 1, -1, 1], [1, 0, 1, -60, 50, 1], [1, 0, 1, 90, 50, 1], [1, 0, 1, 1, 1, NaN]]) refuses(String(wrong), () => loose(monthlyPlan)(...wrong));
});

// ---- 4. A loan
/** Month by month, as a bank's plan does it: interest on what is left, the rest of the payment pays off. */
function byMonth(amount: number, years: number, rate: number, newRate: number, fromYear: number) {
  let left = amount, paid = 0, each = 0; const rows = [{ left, paid }], payments: number[] = [];
  for (let m = 0; m < years * 12; m++) {
    const i = (m < (fromYear - 1) * 12 ? rate : newRate) / 1200;
    if (m === 0 || m === (fromYear - 1) * 12) { let row = 0; for (let k = 1; k <= years * 12 - m; k++) row += (1 + i) ** -k; each = left / row; payments.push(each); } // what all payments are worth today
    const interest = left * i; paid += interest; left -= each - interest;
    if (m % 12 === 11) rows.push({ left, paid });
  }
  return { rows, payments };
}
test("a loan equals a bank's plan, month by month", () => {
  for (const [amount, years, rate, newRate, fromYear] of [[30_000_000, 35, 0.5, 1.5, 6], [3000, 35, 0.5, 1.5, 11], [100, 1, 3, 3, 1], [1e7, 10, 0, 2, 4], [1e7, 10, 2, 0, 4], [1e7, 10, 0, 0, 2], [5e6, 20, 5, 1, 20], [5e6, 7, 1, 4, 1]] as [number, number, number, number, number][]) {
    const r = loan(amount, years, rate, newRate, fromYear), bank = byMonth(amount, years, rate, newRate, fromYear), still = byMonth(amount, years, rate, rate, 1), what = `${amount} ${rate} ${newRate} ${fromYear}`;
    const close = (a: number, b: number, of: string) => assert.ok(Math.abs(a - b) <= amount * 1e-9, `${what}, ${of}: ${a} is not ${b}`);
    close(r.after, bank.payments.at(-1)!, "after"); if (fromYear > 1) close(r.before, bank.payments[0]!, "before");
    close(r.interest, bank.rows.at(-1)!.paid, "interest"); close(r.interestUnchanged, still.rows.at(-1)!.paid, "unchanged"); assert.equal(r.rows.length, years + 1);
    r.rows.forEach((row, i) => { assert.equal(row.year, i); close(row.balance, bank.rows[i]!.left, `left after ${i}`); close(row.interest, bank.rows[i]!.paid, `interest to ${i}`); close(row.balanceUnchanged, still.rows[i]!.left, `unchanged after ${i}`); });
    assert.deepEqual([r.rows.at(-1)!.balance, r.rows.at(-1)!.balanceUnchanged], [0, 0], "paid off to the last yen");
  }
});
test("a loan: what is paid is the loan and its interest", () => { const r = loan(3e7, 35, 0.7, 2, 6); near(r.before * 60 + r.after * 360, 3e7 + r.interest); });
test("a loan: known figures, no change, no interest, a tiny rate", () => {
  near(Math.round(loan(100_000, 30, 6, 6, 2).before * 100) / 100, 599.55); // the textbook's 100,000 at 6% for 30 years
  const same = loan(3e7, 35, 1, 1, 10); near(same.before, same.after); near(same.interest, same.interestUnchanged);
  const free = loan(1200, 10, 0, 0, 5); assert.deepEqual([free.before, free.after, free.interest], [10, 10, 0]); assert.equal(free.rows[5]!.balance, 600);
  assert.ok(Math.abs(loan(1200, 10, 1e-9, 1e-9, 5).before - 10) < 1e-6);
});
test("a loan: nonsense is refused", () => { for (const wrong of [[0, 10, 1, 1, 1], [-5, 10, 1, 1, 1], [1, 0, 1, 1, 1], [1, 10, -1, 1, 1], [1, 10, 1, 101, 1], [1, 10, 1, 1, 0], [1, 10, 1, 1, 11], [1, 10, 1, 1, 2.5], [1, 2.5, 1, 1, 1], [1, 10, "1", 1, 1]]) refuses(String(wrong), () => loose(loan)(...wrong)); });
