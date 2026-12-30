// What the prices say, in one language: every sentence and picture with a figure is made from these.
import { coming, todayInJapan } from "./coming.ts";
import { h, type El } from "./nodes.ts";
import type { Site } from "./site-data.ts";
import { words, type Lang } from "./words.ts";

/** Months back, or the average of 2019. */
export type Back = 1 | 12 | "2019";
export interface Ranked { id: string; by: number; same: boolean }
/** Bills jump with tariffs and state support: they lead only in the month a discount began or ended, where we can say why. */
export const BILLS = ["electricity", "gas"];
export const START = ["milk", "eggs", "bread", "rice", "butter"];

export type Book = ReturnType<typeof book>;
export function book(given: Site, lang: Lang) {
  const site: Site = { ...given, next: coming(given.next) };
  const w = words(lang), { t } = w, { months, things, rate } = site, ids = Object.keys(things), last = months.length - 1;
  const thing = (id: string) => things[id]!;
  /** In yen, for the amount this language shows. "yen" is the dollar. */
  const price = (id: string, m: number): number | null => { if (id === "yen") return rate[m] ?? null; const p = thing(id).JP[m]; return p == null ? null : p * thing(id).share[lang]; };
  const name = (id: string): string => (id === "yen" ? t("A dollar in yen", "1ドル") : thing(id).name[lang]);
  const amount = (id: string): string => (id === "yen" ? t("the price of $1", "円で買うと") : thing(id).amount[lang]);
  const plural = (id: string): boolean => thing(id).name.en.endsWith("s") && id !== "gas";
  const mean = (id: string, year: string): number | null => { const all = months.flatMap((month, i) => { const p = month.startsWith(year) ? price(id, i) : null; return p === null ? [] : [p]; }); return all.length ? all.reduce((a, b) => a + b, 0) / all.length : null; };
  const change = (id: string, m: number, back: Back): number | null => { const was = back === "2019" ? mean(id, "2019") : price(id, m - back), now = price(id, m); return was === null || now === null ? null : (now / was - 1) * 100; };
  /** Whether the survey priced one and the same product all the while. */
  const sameBetween = (id: string, from: string, m: number): boolean => !thing(id).changes.some((c) => c <= months[m]! && c > from);
  const same = (id: string, m: number, back: Back): boolean => sameBetween(id, back === "2019" ? "2019-12" : months[m - back]!, m);
  const ranked = (m: number, back: Back): Ranked[] => ids.flatMap((id) => { const by = change(id, m, back); return by === null ? [] : [{ id, by, same: same(id, m, back) }]; }).sort((a, b) => a.by - b.by);
  const supported = (m: number, id = "electricity"): boolean => thing(id).support.some(([a, b]) => months[m]! >= a && months[m]! <= b);
  const supportTurn = (m: number, id = "electricity"): "" | "began" | "ended" => (m < 1 || supported(m, id) === supported(m - 1, id) ? "" : supported(m, id) ? "began" : "ended");
  /** The biggest fall and rise among things that stayed the same; `aside…` says that a bill would have led. */
  const ends = (m: number, back: Back) => {
    const all = ranked(m, back).filter((x) => x.same), r = back === 1 && supportTurn(m) ? all : all.filter((x) => !BILLS.includes(x.id));
    return { low: r[0]!, high: r.at(-1)!, asideLow: all[0] !== r[0], asideHigh: all.at(-1) !== r.at(-1) };
  };
  /** Whether the month compared with is the thing's highest since 2019: then a fall is a fall from a peak, and we say so. */
  const fromPeak = (id: string, m: number, back: Back): boolean => {
    if (back === "2019" || !same(id, m, "2019") || (change(id, m, back) ?? 0) > -0.5) return false;
    const top = price(id, m - back)!; return months.slice(0, m + 1).every((_, i) => (price(id, i) ?? 0) <= top);
  };
  /** For ph(): "still 53% above 2019". */
  const against2019 = (id: string, m: number): string => {
    const c = Math.round(change(id, m, "2019") ?? 0);
    return t(c === 0 ? "back at its price in 2019" : `${c > 0 ? "still " : ""}${Math.abs(c)}% ${c > 0 ? "above" : "below"} 2019`, c === 0 ? "2019年と|同じ水準" : c > 0 ? `それでも|2019年より|${c}%高い` : `2019年より|${-c}%安い`);
  };
  /** What a headline adds to a fall, for ph(): where the price stands against 2019, for every fall of more than 5% and every
      fall from a peak. Empty for a small fall, for one that is itself since 2019, and for a thing that changed since then. */
  const standing = (id: string, m: number, back: Back): string => (back !== "2019" && same(id, m, "2019") && ((change(id, m, back) ?? 0) < -5 || fromPeak(id, m, back)) ? against2019(id, m) : "");
  /** Words on a coming day: other words on the day itself, none after it. scripts/shell.ts keeps this true in an older page. */
  const until = (date: string, before: string, today: string): El => h("span", { "data-until": date, "data-today": today }, date === todayInJapan() ? today : before);
  const total = (list: string[], m: number): number => list.reduce((sum, id) => sum + (price(id, m) ?? 0), 0);
  return {
    ...w, site, months, ids, last, rate, thing, price, name, amount, mean, change, same, sameBetween, ranked, supported, supportTurn, ends, fromPeak, standing, until, total,
    is: (id: string) => (plural(id) ? "are" : "is"), its: (id: string) => (plural(id) ? "their" : "its"),
    when: (m: number) => w.monthShort(months[m]!), whenLong: (m: number) => w.monthName(months[m]!), whenOnly: (m: number) => w.monthOnly(months[m]!),
  };
}
