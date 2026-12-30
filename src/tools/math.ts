// The sums behind the four tools; nothing here touches a page.
// Rates are per cent a year (1.5 = 1.5%). Money comes back in the unit it came in, yen or 万円, and is never rounded.
// "today" means in today's money: divided by how much prices have risen since. Nonsense throws a RangeError.
// These are calculations from the visitor's own assumptions, not forecasts and not advice.

/** Month and price or index; null where the office published none. */
export type Prices = readonly (readonly [month: string, price: number | null])[];

const no = (why: string): never => { throw new RangeError(why); };
const number = (value: number, what: string, from: number, to = Infinity): number => (typeof value === "number" && Number.isFinite(value) && value >= from && value <= to ? value : no(`${what}: must be a number from ${from} to ${to}`));
const money = (value: number, what: string) => number(value, what, 0);
const rate = (value: number, what: string) => number(value, what, -99, 100); // per cent
const wholeYears = (value: number): number => (Number.isInteger(value) && value >= 1 && value <= 100 ? value : no("years: must be a whole number from 1 to 100"));
const upTo = (years: number) => Array.from({ length: years + 1 }, (_, year) => year);
const grow = (percent: number, years: number) => (1 + percent / 100) ** years;

const monthNumber = (month: string): number => (/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month) ? Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 : no("a month must look like 2026-11"));
const monthName = (n: number) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;

export interface OwnInflation {
  /** Per cent over the whole time. */
  total: number;
  costThen: number;
  costNow: number;
  /** Null for less than twelve months. */
  perYear: number | null;
  /** index with the first month = 100, and change against the month before, in per cent; null where a price is missing. */
  months: { month: string; index: number | null; change: number | null }[];
  /** The points add up to total. */
  parts: { id: string; change: number; points: number }[];
}

/**
 * One's own inflation. weights: what I spend on each thing a month; series: the price or index of each.
 *
 * The formula is that of a fixed basket (Lowe's index). The spending is turned into an amount of each thing, at the
 * prices of the month `spentIn`, and that same basket is priced in every month. A visitor knows what they spend now,
 * so `spentIn` is the last month unless said otherwise, which makes it Paasche's index: "what I buy today would have
 * cost so much then". With spentIn = from it is Laspeyres' index, the kind that consumer price indices are built on.
 * Laspeyres usually comes out higher, as people buy less of what gets dearer; neither is wrong, so the screen must say
 * which basket it means. A plain weighted mean of the changes would be right only for spending of the first month.
 */
export function ownInflation(weights: Readonly<Record<string, number>>, series: Readonly<Record<string, Prices>>, from: string, to: string, spentIn = to): OwnInflation {
  const first = monthNumber(from), last = monthNumber(to);
  monthNumber(spentIn);
  if (first >= last) no("from must come before to");
  const things = Object.entries(weights).filter(([id, spent]) => money(spent, id) > 0).map(([id, spent]) => {
    if (!Object.hasOwn(series, id)) no(`${id}: there is no series`);
    const prices = new Map<string, number>();
    for (const [month, price] of series[id]!) if (price !== null) prices.set(month, price > 0 ? price : no(`${id}: a price must be above 0`));
    const price = (month: string): number => prices.get(month) ?? no(`${id}: no price for ${month}`);
    const amount = spent / price(spentIn);
    price(from); price(to);
    return { id, cost: (month: string) => (prices.has(month) ? amount * price(month) : null), sure: (month: string) => amount * price(month) };
  });
  if (things.length === 0) no("the basket is empty");
  const basket = (month: string) => things.reduce<number | null>((sum, { cost }) => { const one = cost(month); return sum === null || one === null ? null : sum + one; }, 0);
  const costThen = basket(from)!, costNow = basket(to)!, total = (costNow / costThen - 1) * 100, count = last - first;
  const costs = Array.from({ length: count + 1 }, (_, i) => basket(monthName(first + i)));
  return {
    total, costThen, costNow,
    perYear: count < 12 ? null : ((costNow / costThen) ** (12 / count) - 1) * 100,
    months: costs.map((cost, i) => { const before = costs[i - 1] ?? null; return { month: monthName(first + i), index: cost === null ? null : (cost / costThen) * 100, change: cost === null || before === null ? null : (cost / before - 1) * 100 }; }),
    parts: things.map(({ id, sure }) => ({ id, change: (sure(to) / sure(from) - 1) * 100, points: ((sure(to) - sure(from)) / costThen) * 100 })),
  };
}

/** A sum left alone at a yearly interest, and what it buys then, in today's money. Tax on the interest is not taken off. */
export function savingsLater(amount: number, interest: number, inflation: number, years: number) {
  money(amount, "amount"); rate(interest, "interest"); rate(inflation, "inflation");
  const rows = upTo(wholeYears(years)).map((year) => { const sum = amount * grow(interest, year); return { year, sum, buys: sum / grow(inflation, year) }; });
  const { sum, buys } = rows.at(-1)!;
  return { sum, buys, rows };
}

/**
 * The same sum put aside at the end of every month, after a sum at the start.
 *
 * low, middle and high are the same sum done three times, with yearlyReturn - spread, yearlyReturn and
 * yearlyReturn + spread, each the same in every year. They are three assumptions: nothing is simulated, no chance is
 * worked out, low is not the worst that can happen and high not the best. Real returns jump from year to year, and
 * the order of good and bad years counts when money is paid in. Fees and taxes are not taken off.
 *
 * paidInToday counts each payment in the money of its own month, so it can be set beside `today`.
 */
export function monthlyPlan(perMonth: number, start: number, years: number, yearlyReturn: number, spread: number, inflation: number) {
  money(perMonth, "perMonth"); money(start, "start"); wholeYears(years); number(spread, "spread", 0); rate(inflation, "inflation");
  const returns = { low: rate(yearlyReturn - spread, "return minus spread"), middle: rate(yearlyReturn, "yearlyReturn"), high: rate(yearlyReturn + spread, "return plus spread") };
  const course = (percent: number): number[] => {
    const month = grow(percent, 1 / 12), worth = [start];
    for (let year = 1, now = start; year <= years; year++) { for (let m = 0; m < 12; m++) now = now * month + perMonth; worth.push(now); }
    return worth;
  };
  const low = course(returns.low), middle = course(returns.middle), high = course(returns.high);
  // Payments that grow as fast as prices keep their worth: so their sum, brought back to today, is what was paid in.
  const kept = course(inflation);
  return { returns, rows: upTo(years).map((year) => {
    const at = (worth: number[]) => ({ worth: worth[year]!, today: worth[year]! / grow(inflation, year) });
    return { year, paidIn: start + perMonth * 12 * year, paidInToday: at(kept).today, low: at(low), middle: at(middle), high: at(high) };
  }) };
}

/**
 * A loan paid back in equal monthly payments (元利均等返済); a month's interest is a twelfth of the year's rate.
 * The new rate counts from the first month of year `fromYear` of the loan, and the payment is set anew at once, so
 * that the loan still ends on time. Many Japanese loans with a variable rate change the payment only every five
 * years, and by a quarter at most: there the payment moves later than here, and the interest runs on meanwhile.
 */
export function loan(amount: number, years: number, percent: number, newPercent: number, fromYear: number) {
  if (!(money(amount, "amount") > 0)) no("amount: must be above 0");
  wholeYears(years); number(percent, "rate", 0, 100); number(newPercent, "newRate", 0, 100);
  if (!Number.isInteger(fromYear) || fromYear < 1 || fromYear > years) no("fromYear: must be a year of the loan");
  // log1p and expm1, for (1 + i) ** n - 1 loses its digits when the rate is tiny.
  const payment = (left: number, at: number, months: number) => { const i = at / 1200; return i === 0 ? left / months : (left * i) / -Math.expm1(-months * Math.log1p(i)); };
  /** What is left of a sum after some months of the payment that ends it in `of` months. */
  const leftAfter = (sum: number, at: number, months: number, of: number) => { const i = at / 1200, l = Math.log1p(i); return i === 0 ? sum * (1 - months / of) : (sum * Math.expm1(-(of - months) * l)) / Math.expm1(-of * l); };
  const all = years * 12, turn = (fromYear - 1) * 12, atTurn = leftAfter(amount, percent, turn, all);
  const before = payment(amount, percent, all), after = payment(atTurn, newPercent, all - turn);
  const rows = upTo(years).map((year) => {
    const months = year * 12, balance = months <= turn ? leftAfter(amount, percent, months, all) : leftAfter(atTurn, newPercent, months - turn, all - turn);
    return { year, balance, balanceUnchanged: leftAfter(amount, percent, months, all), interest: before * Math.min(months, turn) + after * Math.max(0, months - turn) - (amount - balance) };
  });
  return { before, after, interest: rows.at(-1)!.interest, interestUnchanged: before * all - amount, rows };
}
