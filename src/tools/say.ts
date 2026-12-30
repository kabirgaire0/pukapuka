// Numbers and small words in the two languages. Every sentence of the tools stands twice, side by side: English, then Japanese.
export type Lang = "en" | "ja";

const MAN = 10_000;
const num = (n: number, d = 0) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
/** Three figures are enough for a sum years away: ¥13.6 million, not ¥13,604,112. */
const three = (n: number) => { const p = 10 ** Math.max(0, Math.floor(Math.log10(Math.abs(n) || 1)) - 2); return Math.round(n / p) * p; };

/** Of a sum in millions: ¥1.05, ¥10.5, ¥1,052. */
const places = (n: number) => (Math.abs(n) < 1e7 ? 2 : Math.abs(n) < 1e9 ? 1 : 0);

export function speak(lang: Lang) {
  const ja = lang === "ja", tr = <T>(english: T, japanese: T): T => (ja ? japanese : english);
  const yen = (n: number) => tr(`¥${num(Math.round(n))}`, `${num(Math.round(n))}円`);
  /** 541万円, 1億2,500万円 */
  const oku = (n: number) => {
    const m = Math.round(n / 1000) / 10;
    if (Math.abs(m) < 1) return yen(n);
    if (Math.abs(m) < 1e4) return `${num(m, Math.abs(m) < 100 && m % 1 ? 1 : 0)}万円`;
    const o = Math.floor(m / 1e4), rest = Math.round(m % 1e4);
    return `${o}億${rest ? `${num(rest)}万` : ""}円`;
  };
  const percent = (v: number) => `${v.toLocaleString("en-US", { maximumFractionDigits: 2 }).replace("-", "−")}%`;
  return {
    ja, tr, num, yen, oku, percent,
    /** A sum in a sentence. */
    short: (n: number) => (ja ? oku(three(n)) : Math.abs(n) >= 1e6 ? `¥${num(n / 1e6, places(n))} million` : yen(Math.round(n / 1000) * 1000)),
    /** The same sum in a chart, rounded as the sentence is. */
    inChart: (v: number, slim = false) => {
      if (!ja) return v >= 1e6 ? `¥${num(v / 1e6, places(v))}m` : yen(Math.round(v / 1000) * 1000);
      const n = three(v), text = n >= 1e8 ? `${(n / 1e8).toLocaleString("en-US", { maximumFractionDigits: 2 })}億円` : oku(n);
      return slim && n >= MAN ? text.replace("円", "") : text;
    },
    tick: (v: number) => (v === 0 ? "" : ja ? oku(v).replace("円", "") : `¥${num(v / 1e6, v % 1e6 ? 1 : 0)}m`),
    /** What a slider of money shows: the English reader gets 万円 beside it. */
    money: (v: number): string[] => (ja ? [oku(v)] : v >= MAN ? [yen(v), `${num(v / MAN, v % MAN && v < 100 * MAN ? 1 : 0)}万円`] : [yen(v)]),
    one: (v: number) => `${num(v, 1)}%`,
    signed: (v: number, d = 1) => `${Math.abs(v) < 0.5 / 10 ** d ? "" : v > 0 ? "+" : "−"}${num(Math.abs(v), d)}%`,
    years: (n: number) => tr(`${n} year${n === 1 ? "" : "s"}`, `${n}年`),
    month: (month: string) => { const [y, m] = month.split("-") as [string, string]; return tr(`${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+m - 1]} ${y}`, `${y}年${+m}月`); },
  };
}

/** A headline: *a figure* is marked, "\n" is a new line, and in Japanese "|" is where a line may break. */
export type Piece = { text: string; mark: boolean };
export const pieces = (text: string): Piece[][][] =>
  text.split("\n").map((line) => line.split("|").map((phrase) => phrase.split("*").map((part, i) => ({ text: part, mark: i % 2 === 1 })).filter(({ text }) => text !== "")));
export const plain = (text: string) => text.replaceAll("\n", " ").replace(/[*|]/g, "");
