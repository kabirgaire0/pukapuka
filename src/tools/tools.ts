// The first four tools without a page (the fifth: takehome.ts): what each slider offers, and what a set of entries comes to, in words and as a chart.
import type { Chart } from "./chart.ts";
import { loan, monthlyPlan, ownInflation, savingsLater, type OwnInflation, type Prices } from "./math.ts";
import { speak, type Lang } from "./say.ts";

/** The tools that live.ts runs; "takehome" has files of its own. Which are on: list.ts. */
export type OwnId = "inflation" | "savings" | "invest" | "loan";
export type ToolId = OwnId | "takehome";
export type Household = "alone" | "two_or_more";
export type Spending = Record<string, number>;

/** What the tools need of app/data/, read at the build by figures.ts. */
export interface Figures {
  /** The months of every index below. */
  months: string[];
  /** All items, without the rent that owners would pay to themselves. */
  all: (number | null)[];
  /** The ten kinds of spending; housing, too, without that rent. */
  groups: { id: string; index: (number | null)[] }[];
  spending: Record<Household, Spending> & { year: number };
  deposit: { percent: number; month: string };
}
/** An example, not a statistic: the Bank of Japan publishes no average rate for home loans. */
const MORTGAGE = 2;

const MAN = 10_000;
const span = (a: number, b: number, step: number) => Array.from({ length: Math.round((b - a) / step) + 1 }, (_, k) => +(a + k * step).toFixed(4));
/** A list of values, so that a hand can reach both 10万円 and 1億円. */
const SUMS = [...span(0, 95, 5), ...span(100, 480, 20), ...span(500, 950, 50), ...span(1000, 4900, 100), ...span(5000, 10000, 250)].map((v) => v * MAN);
export const yearOf = ({ months }: Figures) => +months.at(-1)!.slice(0, 4);

// ---- Words

const KINDS: Record<string, [en: string, ja: string]> = { food: ["Food", "食費"], housing: ["Housing", "住居"], utilities: ["Energy, water", "光熱・水道"], furniture: ["Home goods", "家具・家事"], clothes: ["Clothes", "衣類・靴"], health: ["Health", "保健・医療"], transport: ["Transport, phone", "交通・通信"], education: ["School", "教育"], leisure: ["Leisure", "教養・娯楽"], other: ["Other", "その他"] };
export const kindName = (id: string, lang: Lang) => KINDS[id]?.[lang === "ja" ? 1 : 0] ?? id;

export const WORDS = {
  en: {
    tools: "Tools", inflation: "My inflation", savings: "My savings", invest: "Saving monthly", loan: "My loan", takehome: "My pay",
    advice: "A calculation, not advice.", reset: "Reset", note: "How this is worked out", below: "It can also end below what you paid in.",
    today: "In today’s money", then: "In the money of that year", alone: "Living alone", two_or_more: "Two or more", month: "Month", year: "Year", spent: ", yen a month", change: ", prices ",
    script: "To try your own numbers, this page needs JavaScript.",
    kept: "Your entries are kept on this device and sent nowhere. They also stand in the page’s address, so a link you copy carries them. “Reset” clears them.",
  },
  ja: {
    tools: "試算", inflation: "わたしの物価", savings: "貯金", invest: "積立", loan: "住宅ローン", takehome: "手取り",
    advice: "試算です。投資などの助言ではありません。", reset: "最初に戻す", note: "データと注意点", below: "積み立てた額より減ること（元本割れ）もあります。",
    today: "今のお金の価値で", then: "その年の金額で", alone: "一人暮らし", two_or_more: "二人以上", month: "月", year: "年", spent: "、毎月の支出", change: "、価格の変化",
    script: "ご自分の数字で試すには、JavaScriptが必要です。",
    kept: "入力した数字はこの端末に保存され、どこにも送信されません。ページのアドレスにも入るので、コピーしたリンクを人に送ると相手にも見えます。「最初に戻す」で消えます。",
  },
} as const;

/** What stands behind the "i" of a tool. */
export function notes(id: OwnId, lang: Lang, fig: Figures): string[] {
  const { tr, month } = speak(lang), example = tr("The starting rate is an example.", "はじめの金利は例で、統計の数字ではありません。");
  const official = tr(`The starting rate is official: the average of the rates that banks post for ordinary deposits, Bank of Japan, ${month(fig.deposit.month)}.`, `はじめの金利は、日本銀行が公表する普通預金の平均（${month(fig.deposit.month)}）です。`);
  const own: Record<OwnId, string[]> = {
    inflation: tr([
      "Pull a column to what you spend on it in a month. Your figure is the official price index of each of the ten groups, weighted by your own spending instead of the average household’s.",
      `It starts from the average spending of people living alone in ${fig.spending.year}. Its housing is an average of people who pay rent and people who pay none, so put in your own.`,
      "The official figure here leaves out the rent that owners would pay to themselves, as yours does. Source: Statistics Bureau of Japan, consumer price index and household survey; the sums are ours.",
    ], [
      "棒を動かして、毎月の支出に合わせてください。10の費目それぞれの消費者物価指数を、平均的な家計ではなく、あなたの支出の割合で平均しています。",
      `はじめの金額は、${fig.spending.year}年の一人暮らしの平均です。住居費は、家賃を払う人と払わない人をならした平均なので、ご自分の金額に直してください。`,
      "全国平均もあなたの数字も、持ち家の人が自分に払うとみなす家賃（帰属家賃）は含みません。出典：総務省統計局「消費者物価指数」「家計調査」をもとに計算。",
    ]),
    savings: tr([
      "Interest is added once a year, before tax. “Buys” is the later sum in today’s money: divided by what prices have done until then.",
      `${official} The 2% a year for prices is a round number, not a forecast. The cartons stand for anything whose price rises like all the others.`,
    ], [
      "利息は年に1回つくものとし、税金は引いていません。「今の価値」は、将来の金額をそれまでの物価の上昇で割り戻したものです。",
      `${official}物価の年2%は切りのよい数字で、予測ではありません。牛乳は、平均と同じように値上がりするものの代表です。`,
    ]),
    invest: tr([
      "Three assumptions, not a forecast, and not the best and worst case: the return you set, and the same minus and plus “give or take”, every year alike. Real returns jump about and can be below zero.",
      "A bonus is spread over the twelve months. No tax and no fees are taken off. All starting values are round examples.",
    ], [
      "3本の線は仮定で、予測でも、最良・最悪の場合でもありません。想定利回りと、そこから「幅」を引いた場合、足した場合を、毎年同じとして計算しています。実際の利回りは年ごとに大きく動き、マイナスになることもあります。",
      "ボーナス月の加算は12か月にならしています。税金と手数料は引いていません。はじめの数字はすべて例です。",
    ]),
    loan: tr([
      "Equal monthly payments, no fees, no payments from a bonus. When the rate changes, the payment is worked out anew for the years that are left.",
      `${example} The new rate is an example too, not a forecast. Your own contract may change the payment later than the rate.`,
    ], [
      "毎月の返済額が同じ「元利均等返済」で、手数料とボーナス返済は含みません。金利が変わると、残りの年数で返済額を計算し直します。",
      `${example}変わったあとの金利も例で、予測ではありません。実際の契約では、返済額が金利より遅れて変わることもあります。`,
    ]),
  };
  return [...own[id], WORDS[lang].kept];
}

// ---- Sliders

/** `key` is the entry's name in the address. */
export interface Dial { key: string; label: string; steps: number[]; start: number; show(v: number): string[] }
export type Entries = Record<string, number>;

export function dialsOf(id: Exclude<OwnId, "inflation">, lang: Lang, fig: Figures): Dial[] {
  const { tr, ja, percent, money, oku, years } = speak(lang), end = yearOf(fig), pc = (v: number) => [percent(v)];
  const dial = (key: string, en: string, japanese: string, steps: number[], start: number, show: (v: number) => string[]): Dial => ({ key, label: tr(en, japanese), steps: [...new Set([...steps, start])].sort((a, b) => a - b), start, show });
  const time = dial("y", "For", "期間", span(1, 40, 1), 20, (v) => [years(v), tr(`to ${end + v}`, `${end + v}年まで`)]);
  if (id === "savings") return [
    dial("a", "I have", "貯金額", SUMS.slice(2), 500 * MAN, money),
    dial("r", "The bank pays a year", "預金金利（年）", span(0, 5, 0.1), fig.deposit.percent, pc),
    dial("p", "Prices rise a year", "物価の上昇（年）", span(-1, 8, 0.1), 2, pc), time];
  if (id === "invest") return [
    dial("m", "Every month", "毎月の積立", [...span(0, 95_000, 5000), ...span(100_000, 500_000, 10_000)], 30_000, money),
    dial("b", "From each of two bonuses", "ボーナス月の加算", [...span(0, 95, 5), ...span(100, 300, 10)].map((v) => v * MAN), 100_000, (v) => (ja ? [oku(v), "年2回"] : money(v))),
    dial("s", "Already there", "すでにある額", SUMS, 0, money), time,
    dial("r", "It returns a year", "想定利回り（年）", span(0, 10, 0.5), 3, pc),
    dial("d", "Give or take", "利回りの幅", span(0, 6, 0.5), 4, (v) => [`± ${percent(v)}`]),
    dial("p", "Prices rise a year", "物価の上昇（年）", span(0, 8, 0.5), 2, pc)];
  return [
    dial("a", "I borrow", "借入額", SUMS.slice(10), 4000 * MAN, money),
    dial("y", "Over", "返済期間", span(5, 50, 1), 35, (v) => [years(v)]),
    dial("r", "At a rate of", "はじめの金利", span(0, 8, 0.1), MORTGAGE, pc),
    dial("n", "The rate becomes", "変わったあとの金利", span(0, 8, 0.1), MORTGAGE + 1, pc),
    dial("f", "From year", "金利が変わる年", span(1, 35, 1), 6, (v) => [tr(`${v}`, `${v}年目`)])];
}
/** The place on a slider that lies nearest to a value: an address may hold anything. */
export const nearest = ({ steps, start }: Dial, given: unknown): number => {
  const v = given === undefined || given === null || given === "" ? NaN : Number(given), want = Number.isFinite(v) ? v : start;
  return steps.reduce((best, s, i) => (Math.abs(s - want) < Math.abs(steps[best]! - want) ? i : best), 0);
};
export const entriesOf = (dials: Dial[], given: Record<string, unknown> = {}): Entries => Object.fromEntries(dials.map((d) => [d.key, d.steps[nearest(d, given[d.key])]!]));

// ---- What the entries come to

export interface Result {
  /** Marked up as say.ts has it. */
  headline: string;
  chart: Chart;
  /** Savings: of a hundred cartons, how many the money still buys after so many years, and the sentence above them. */
  cartons?(year: number): { left: number; title: string };
  /** The loan: the payment before and after. */
  towers?: { label: string; yen: number }[];
}

export function savings(V: Entries, real: boolean, lang: Lang, fig: Figures): Result {
  const { tr, ja, yen, oku, short, inChart, tick, years } = speak(lang), later = (i: number) => yearOf(fig) + i, r = savingsLater(V.a!, V.r!, V.p!, V.y!);
  const v = r.rows.map((o) => (real ? o.buys : o.sum)), sum = real ? short(r.sum) : `*${short(r.sum)}*`, buys = real ? `*${short(r.buys)}*` : short(r.buys);
  return {
    headline: ja ? `銀行の${oku(V.a!)}は、|${V.y}年後に|${sum}になる計算です。\nそれで買えるのは、|今の${buys}分です。` : `In ${years(V.y!)}, ${yen(V.a!)} in the bank would be ${sum},\nand would buy what ${buys} buys today.`,
    chart: { back: "#6B3FD4", inkTicks: true, hi: Math.max(...v, V.a!) * 1.15, year: later, flag: flag(lang, fig), tick, value: inChart, series: [
      { kind: "area", colour: "#FFC21A", v, name: real ? tr("Would buy", "今の価値で") : tr("In the bank", "預金残高") },
      { kind: "line", colour: "#fff", v: r.rows.map(() => V.a!), name: tr("You have now", "今の貯金") }] },
    cartons: (i) => {
      const left = Math.round((r.rows[i]!.buys / r.rows[0]!.buys) * 100);
      return { left, title: i === 0 ? tr("What buys 100 cartons today", "今、牛乳を100本買えるお金") : tr(`What buys 100 cartons today would buy ${left}${left > 100 ? "" : ` in ${later(i)}`}`, `今、牛乳100本を買えるお金で、${later(i)}年に買えるのは${left}本`) };
    },
  };
}

export function invest(V: Entries, real: boolean, lang: Lang, fig: Figures): Result {
  const { tr, ja, percent, short, inChart, tick, years } = speak(lang), r = monthlyPlan(V.m! + V.b! / 6, V.s!, V.y!, V.r!, V.d!, V.p!), key = real ? "today" : "worth";
  const get = (course: "low" | "middle" | "high") => r.rows.map((o) => o[course][key]), low = get("low"), middle = get("middle"), high = get("high"), paid = r.rows.map((o) => (real ? o.paidInToday : o.paidIn));
  const end = V.y!, from = percent(r.returns.low), upTo = percent(r.returns.high), at = percent(V.r!), range = `*${short(low[end]!).replace(ja ? /円$/ : " million", "")}${tr(" to ", "〜")}${short(high[end]!)}*`;
  return {
    headline: !high[end] ? tr("Move a slider to put something in.", "つまみを動かして、積立額を決めてください。")
      : ja ? `${V.y}年間に積み立てる額は、|${real ? "今の価値で" : ""}${short(paid[end]!)}。\n${V.d === 0 ? `利回りが年${at}なら、|*${short(middle[end]!)}*` : `利回りが年${from}〜${upTo}なら、|${range}`}|になる計算です。`
      : `${real ? "In today’s money, you" : "You"} pay in ${short(paid[end]!)} over ${years(V.y!)}.\n${V.d === 0 ? `At ${at} a year it would become *${short(middle[end]!)}*` : `At ${from} to ${upTo} a year it would become ${range}`}.`,
    chart: { back: "#08805E", hi: Math.max(...high, ...paid) * 1.08 || 1, year: (i) => yearOf(fig) + i, flag: flag(lang, fig), tick, value: inChart, series: [
      { kind: "band", colour: "#FFC21A", opacity: 0.45, to: 1, v: high, name: V.d ? tr(`At ${upTo}`, `年${upTo}`) : "" },
      { kind: "none", colour: "#FFC21A", v: low, name: V.d ? tr(`At ${from}`, `年${from}`) : "" },
      { kind: "area", colour: "#fff", opacity: 0.32, v: paid, name: tr("Paid in", "積立額"), edge: "#fff" },
      { kind: "line", colour: "#FFC21A", v: middle, name: tr(`At ${at}`, `年${at}`) }] },
  };
}

export function loanResult(V: Entries, lang: Lang, fig: Figures): Result {
  const { tr, ja, yen, percent, short, inChart, tick } = speak(lang), from = Math.min(V.f!, V.y!), r = loan(V.a!, V.y!, V.r!, V.n!, from);
  const d = r.after - r.before, all = r.interest - r.interestUnchanged, at = percent(V.r!), same = Math.abs(d) < 1;
  return {
    headline: ja ? (same ? `毎月の返済額は、|ずっと*${yen(r.before)}*です。\n利息は全部で${short(r.interest)}です。` : `毎月の返済額が|*${yen(Math.abs(d))}*${d > 0 ? "増えます" : "減ります"}。\n利息は${short(Math.abs(all))}${all > 0 ? "増えて" : "減って"}、|全部で${short(r.interest)}です。`)
      : same ? `*${yen(r.before)}* a month, all the way.\nInterest in all: ${short(r.interest)}.` : `The payment ${d > 0 ? "goes up" : "comes down"} by *${yen(Math.abs(d))}* a month.\nThat is ${short(Math.abs(all))} ${all > 0 ? "more" : "less"} interest in all: ${short(r.interest)}.`,
    chart: { hi: Math.max(V.a!, r.interest) * 1.08, mark: from - 1, room: 226, year: (i) => yearOf(fig) + i, flag: flag(lang, fig), tick, value: inChart, series: [
      { kind: "area", colour: "#6B3FD4", v: r.rows.map((o) => o.balance), name: tr("Still owed", "借入残高"), edge: "#FFC21A" },
      { kind: "line", colour: "#fff", dash: true, v: r.rows.map((o) => o.balanceUnchanged), name: tr(`If it stayed at ${at}`, "金利が変わらない場合"), brief: tr(`Still ${at}`, `${at}のまま`) },
      { kind: "line", colour: "#FF9DB1", v: r.rows.map((o) => o.interest), name: tr("Interest so far", "利息の累計") }] },
    towers: [{ label: tr(`At ${at}, a month`, `毎月（${at}）`), yen: r.before }, { label: tr(`At ${percent(V.n!)}, from year ${from}`, `${from}年目から（${percent(V.n!)}）`), yen: r.after }],
  };
}
const flag = (lang: Lang, fig: Figures) => (i: number) => { const { tr, years } = speak(lang), year = yearOf(fig) + i; return i === 0 ? tr("Now", "今") : tr(`${years(i)}, ${year}`, `${i}年後 ${year}年`); };

// ---- My own inflation

/** What a household spends, in steps of ¥1,000 as the columns have it. */
export const startOf = (fig: Figures, who: Household): Spending => Object.fromEntries(fig.groups.map(({ id }) => [id, Math.round((fig.spending[who][id] ?? 0) / 1000) * 1000]));
/** The years one can look back: those for which every index exists. */
export const backs = ({ months, groups }: Figures) => [1, 5, 10, 20].filter((y) => { const at = months.length - 1 - y * 12; return at >= 0 && groups.every(({ index }) => index[at] !== null); });
export const sameAs = (fig: Figures, W: Spending, who: Household) => { const o = startOf(fig, who); return fig.groups.every(({ id }) => o[id] === W[id]); };
export const readSpending = (fig: Figures, given: unknown): Spending => {
  const list = String(given ?? "").split("-").map(Number);
  return list.length === fig.groups.length && list.every((v) => Number.isFinite(v) && v >= 0 && v <= 500) ? Object.fromEntries(fig.groups.map(({ id }, i) => [id, list[i]! * 1000])) : startOf(fig, "alone");
};
export const readBack = (fig: Figures, given: unknown) => { const can = backs(fig); return can.find((y) => y === Number(given)) ?? (can.includes(5) ? 5 : can.at(-1)!); };
export const writeSpending = (fig: Figures, W: Spending) => fig.groups.map(({ id }) => Math.round(W[id]! / 1000)).join("-");

/** Null when nothing is spent. The averages are those of the survey's year; what a visitor sets is what they spend now. */
export function ownRate(W: Spending, years: number, fig: Figures): OwnInflation | null {
  if (fig.groups.every(({ id }) => !W[id])) return null;
  const to = fig.months.at(-1)!, from = fig.months.at(-1 - years * 12)!, untouched = sameAs(fig, W, "alone") || sameAs(fig, W, "two_or_more");
  const lines: Record<string, Prices> = Object.fromEntries(fig.groups.map(({ id, index }) => [id, index.map((v, i) => [fig.months[i]!, v] as const)]));
  return ownInflation(W, lines, from, to, untouched ? `${fig.spending.year}-07` : to);
}
export const changeOf = ({ index }: { index: (number | null)[] }, years: number) => (index.at(-1)! / index.at(-1 - years * 12)!) * 100 - 100;

export function inflation(W: Spending, years: number, lang: Lang, fig: Figures): Result | null {
  const r = ownRate(W, years, fig);
  if (r === null) return null;
  const { tr, ja, yen, one, signed, month } = speak(lang), first = fig.months.length - 1 - years * 12, base = fig.all[first]!, off = fig.all.slice(first).map((v) => (v === null ? null : (v / base) * 100)), total = off.at(-1)! - 100;
  const mine = r.months.map(({ index }) => index), seen = [...mine, ...off].filter((v) => v !== null), costs = r.costNow - r.costThen, hundred = yen(Math.round(Math.abs(costs) / 100) * 100), rate = `*${one(Math.abs(r.total))}*`;
  const filled = (v: (number | null)[]) => v.map((value, i) => value ?? v[i - 1] ?? 100);
  return {
    headline: ja ? `あなたの物価は|${years}年で${rate}${r.total >= 0 ? "上がりました" : "下がりました"}。|全国平均は${signed(total)}。\n同じ暮らしにかかるお金は、|毎月${hundred}${costs >= 0 ? "増えています" : "減っています"}。`
      : `Your prices ${r.total >= 0 ? "rose" : "fell"} ${rate} in ${years === 1 ? "a year" : `${years} years`}. The official figure is ${one(total)}.\nThe same things cost you ${hundred} ${costs >= 0 ? "more" : "less"} a month.`,
    chart: { lo: Math.min(...seen) - 1, hi: Math.max(...seen) + 1, unit: 12, year: (i) => { const m = fig.months[first + i]!; return m.endsWith("-01") ? +m.slice(0, 4) : null; }, flag: (i) => month(fig.months[first + i]!), tick: (v) => signed(v - 100, 0), value: (v) => signed(v - 100), series: [
      { kind: "line", colour: "#BDE5FF", v: filled(off), name: tr("Official", "全国平均") },
      { kind: "line", colour: "#FFC21A", v: filled(mine), name: tr("You", "あなた") }] },
  };
}
export const emptyBasket = (lang: Lang) => speak(lang).tr("Pull up a column to see your own inflation.", "棒を動かすと、あなたの物価がわかります。");

// ---- The choice of tools, each with its answer for the starting values

export interface Tile { id: ToolId; lead: string; figure: string; title: string; text: string }
export function tiles(lang: Lang, fig: Figures): Tile[] {
  const { tr, num, yen, percent, signed, oku } = speak(lang), back = readBack(fig, 5);
  const S = entriesOf(dialsOf("savings", lang, fig)), G = entriesOf(dialsOf("invest", lang, fig)), L = entriesOf(dialsOf("loan", lang, fig));
  const own = ownRate(startOf(fig, "alone"), back, fig)!.total, buys = savingsLater(100, S.r!, S.p!, S.y!).buys, plan = monthlyPlan(G.m! + G.b! / 6, G.s!, G.y!, G.r!, G.d!, G.p!), end = plan.rows.at(-1)!;
  const of = (worth: number) => num((worth / end.paidInToday) * 100), owed = loan(L.a!, L.y!, L.r!, L.n!, L.f!), low = percent(plan.returns.low), high = percent(plan.returns.high);
  return [
    { id: "inflation", lead: tr("From official prices", "公的統計から"), figure: signed(own), title: tr("My own inflation", "わたしの物価"), text: tr(`How much more living alone costs than ${back} years ago. And you?`, `一人暮らしにかかるお金の、${back}年間の変化です。あなたは？`) },
    { id: "savings", lead: tr(`An example: prices up ${percent(S.p!)} a year`, `例：物価が年${percent(S.p!)}上がると`), figure: yen(buys), title: tr("What my savings will buy", "貯金で買えるもの"), text: tr(`What ¥100 in the bank would buy after ${S.y} years, at ${percent(S.r!)} interest.`, `普通預金に100円を${S.y}年。買えるのは、今の${num(buys)}円分です（金利${percent(S.r!)}）。`) },
    { id: "invest", lead: tr(`An example: ${low} to ${high} a year`, `例：利回りが年${low}〜${high}なら`), figure: tr(`¥${of(end.low.today)} to ¥${of(end.high.today)}`, `${of(end.low.today)}〜${of(end.high.today)}円`), title: tr("Saving every month", "毎月の積立"), text: tr(`What each ¥100 paid in would buy after ${G.y} years, prices up ${percent(G.p!)} a year.`, `積み立てた100円が、${G.y}年後に今の何円分になるか（物価は年${percent(G.p!)}上昇）。`) },
    { id: "loan", lead: tr(`An example: ${percent(L.r!)} becomes ${percent(L.n!)}`, `例：金利が${percent(L.r!)}から${percent(L.n!)}になると`), figure: `+${yen(owed.after - owed.before)}`, title: tr("A loan when the rate moves", "住宅ローンと金利"), text: tr(`More a month from year ${L.f}, on ¥${num(L.a! / 1e6)} million over ${L.y} years.`, `${oku(L.a!)}を${L.y}年で返すとき、${L.f}年目から毎月増える額です。`) },
  ];
}
