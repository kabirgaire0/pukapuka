// The two languages: how each writes money, months and changes, and which text of a pair it takes.
import type { Month } from "../../pipeline/contract.ts";
import { h, type El } from "./nodes.ts";

export const LANGS = ["ja", "en"] as const;
export type Lang = (typeof LANGS)[number];

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const grouped = (n: number, digits = 0): string => n.toLocaleString("en", { maximumFractionDigits: digits });
const signed = (n: number, digits: number): string => `${Number(Math.abs(n).toFixed(digits)) === 0 ? "" : n < 0 ? "−" : "+"}${Math.abs(n).toFixed(digits)}%`;

/** "+14%". Nothing in front of a zero. */
export const pct = (n: number): string => signed(n, 0);
/** "+2.6%". */
export const tenth = (n: number): string => signed(n, 1);
export const clamp = (n: number, from: number, to: number): number => Math.max(from, Math.min(to, n));

export type Speech = ReturnType<typeof words>;
export function words(lang: Lang) {
  const t = <T>(en: T, ja: T): T => (lang === "ja" ? ja : en);
  const monthOf = (month: Month) => Number(month.slice(5));
  const yen = (n: number): string => t(`¥${grouped(Math.round(n))}`, `${grouped(Math.round(n))}円`);
  return {
    lang, t, yen,
    /** "東京の|卵は|高い": each part stays on one line. */
    ph: (text: string): El[] => text.split("|").map((part) => h("span", { class: "ph" }, part)),
    /** "¥40 million", "4,000万円". */
    yenBig: (n: number): string => (lang === "ja"
      ? n >= 1e8 ? `${grouped(n / 1e8, 2)}億円` : n >= 1e4 ? `${grouped(n / 1e4, 1)}万円` : yen(n)
      : n >= 1e6 && n % 1e5 === 0 ? `¥${n / 1e6} million` : yen(n)),
    /** "November 2026", "2026年11月". */
    monthName: (month: Month): string => t(`${MONTHS[monthOf(month) - 1]} ${month.slice(0, 4)}`, `${month.slice(0, 4)}年${monthOf(month)}月`),
    /** "Nov 2026", "2026年11月". */
    monthShort: (month: Month): string => t(`${MONTHS[monthOf(month) - 1]!.slice(0, 3)} ${month.slice(0, 4)}`, `${month.slice(0, 4)}年${monthOf(month)}月`),
    monthOnly: (month: Month): string => t(MONTHS[monthOf(month) - 1]!, `${monthOf(month)}月`),
    /** "2027-01-22" as "22 January 2027", "2027年1月22日"; short, without the year. */
    day: (date: string, short = false): string => t(
      `${Number(date.slice(8))} ${MONTHS[monthOf(date.slice(0, 7)) - 1]}${short ? "" : ` ${date.slice(0, 4)}`}`,
      `${short ? "" : `${date.slice(0, 4)}年`}${monthOf(date.slice(0, 7))}月${Number(date.slice(8))}日`),
  };
}
