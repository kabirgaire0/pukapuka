// What is left of a year's pay: the sums alone; the rules stand in takehome-rules.ts. For an employee in Tokyo, insured
// with 協会けんぽ, twelve equal months without a bonus, no other income or deduction.
import { RULE } from "./takehome-rules.ts";

export interface Who { pay: number; care: boolean; dependants: number }
export const PARTS = ["health", "pension", "employment", "incomeTax", "residentTax"] as const;
export type Part = (typeof PARTS)[number];
export type Cut = Record<Part | "left", number>;

const sen = (v: number) => Math.round(v * 100) / 100, down = (v: number, to: number) => Math.floor(v / to + 1e-9) * to;

export const grade = (monthly: number) => {
  const { standard, from } = RULE.grades.value, { lowest, highest } = RULE.pensionGrades.value, at = standard[from.findLastIndex((start) => monthly >= start)]!;
  return { health: at, pension: Math.max(lowest, Math.min(highest, at)) };
};
/** The employee's half of a month's premiums, in yen and sen as the table prints them. */
export const halves = (monthly: number, care: boolean) => {
  const on = grade(monthly), half = (pay: number, rate: number) => sen((pay * rate) / 2);
  return { health: half(on.health, RULE.health.value), care: care ? half(on.health, RULE.care.value) : 0, support: half(on.health, RULE.childSupport.value), pension: half(on.pension, RULE.pension.value) };
};
/** 50 sen and less are dropped, more counts as a yen. */
export const toYen = (v: number) => Math.ceil(sen(v) - 0.5);

/** Pay less the salary deduction, by the tax agency's table for 2026 and 2027. Below 6.6 million it goes in steps of 4,000 yen. */
export function incomeFromPay(pay: number, least: number = RULE.salaryLeast.value): number {
  if (pay < least + 1000) return 0;
  if (pay < 2_191_000) return pay - least;
  if (pay < 2_200_000) return pay < 2_193_000 ? 1_451_000 : pay < 2_196_000 ? 1_453_000 : 1_456_000;
  const at = pay >= 6_600_000 ? pay : down(pay, 4000);
  return Math.floor((at < 3_600_000 ? at * 0.7 - 80_000 : at < 6_600_000 ? at * 0.8 - 440_000 : at < 8_500_000 ? at * 0.9 - 1_100_000 : at - 1_950_000) + 1e-6);
}
export const basicDeduction = (income: number) => RULE.basic.value.find(([upTo]) => income <= upTo)?.[1] ?? 0;
export const taxBase = (income: number, off: number) => down(Math.max(0, income - off), 1000);
export const incomeTax = (base: number) => { const [, rate, off] = RULE.brackets.value.find(([upTo]) => base <= upTo)!; return sen(base * rate - off); };
export const yearEndTax = (tax: number) => down(tax * (1 + RULE.onTop.value), 100);

const adjustment = (base: number, dependants: number) => {
  const { basic, dependant, share, upTo } = RULE.residentGap.value, gap = basic + dependants * dependant;
  return share * (base <= upTo ? Math.min(gap, base) : Math.max(gap - (base - upTo), 50_000));
};
/** The resident tax on this year's pay; it is paid from June of the next year. */
export function residentTax(income: number, social: number, dependants: number): number {
  const { rate, flat } = RULE.resident.value, off = RULE.residentOff.value, base = taxBase(income, social + off.basic + dependants * off.dependant);
  return down(Math.max(0, base * rate - adjustment(base, dependants)), 100) + flat;
}

/** A whole year, in yen. Health holds care insurance and the child support levy too. */
export function takeHome({ pay, care, dependants }: Who): Cut {
  const monthly = Math.floor(pay / 12), half = halves(monthly, care);
  const health = 12 * (toYen(half.health + half.care) + toYen(half.support)), pension = 12 * toYen(half.pension), employment = 12 * toYen(monthly * RULE.employment.value), social = health + pension + employment;
  const income = incomeFromPay(pay), national = yearEndTax(incomeTax(taxBase(income, social + basicDeduction(income) + dependants * RULE.dependant.value))), resident = residentTax(incomeFromPay(pay, RULE.residentSalaryLeast.value), social, dependants);
  return { health, pension, employment, incomeTax: national, residentTax: resident, left: pay - social - national - resident };
}

export const TEN = 10_000, MIN = 2_000_000, MAX = 20_000_000;
/** A raise cut up: what goes where, and what is left of it, as the difference of two full sums. */
export function raise(who: Who, more: number): Cut {
  const a = takeHome(who), b = takeHome({ ...who, pay: who.pay + more });
  return Object.fromEntries([...PARTS, "left" as const].map((key) => [key, b[key] - a[key]])) as Cut;
}
/** Why the next 10,000 yen leave less: "grade" when the insurance goes up a step within them, "basic" when the basic deduction gets smaller. */
export type Kind = "grade" | "basic" | null;
export type Next = Cut & { kind: Kind };
export function nextTen(who: Who): Next {
  const to = who.pay + TEN, basic = (pay: number) => basicDeduction(incomeFromPay(pay)), monthly = (pay: number) => grade(Math.floor(pay / 12)).health;
  return { ...raise(who, TEN), kind: basic(who.pay) !== basic(to) ? "basic" : monthly(who.pay) !== monthly(to) ? "grade" : null };
}
export interface Fall { pay: number; left: number; kind: Kind }
/** Every place from MIN to MAX, in steps of 10,000 yen: what 10,000 yen more leave. */
export function everyTen(who: Omit<Who, "pay">): Fall[] { const out: Fall[] = []; for (let pay = MIN; pay < MAX; pay += TEN) { const { left, kind } = nextTen({ ...who, pay }); out.push({ pay, left, kind }); } return out; }
export const falls = (who: Omit<Who, "pay">): Fall[] => everyTen(who).filter(({ left }) => left < 0);
/** The first pay above a fall that leaves as much as the pay before it. */
export function madeGood(who: Who): number { const { left } = takeHome(who); let pay = who.pay + TEN; while (takeHome({ ...who, pay }).left < left) pay += TEN; return pay; }
