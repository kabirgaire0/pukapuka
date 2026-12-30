// Where the page tests read: the built pages in DIST_DIR (or dist/) and the data they were built from,
// in DATA_DIR (or data/). A trial build can so be tested without touching dist/.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { TOOLS } from "../../src/tools/list.ts";
import type { CpiFile, Month, Point, ThingFile } from "../../pipeline/contract.ts";

export const DIST = process.env.DIST_DIR ?? "dist";
export const file = (path: string): Buffer => readFileSync(join(DIST, path));
export const built = (path: string): string => file(path).toString("utf8");
export const filesIn = (): string[] => readdirSync(DIST, { recursive: true, encoding: "utf8" }).filter((path) => /\.\w+$|_headers$|LICENSE-[\w-]+$/.test(path)).sort();
const dataPath = (path: string) => join(process.env.DATA_DIR ?? "data", path);
export const data = (path: string) => JSON.parse(readFileSync(dataPath(path), "utf8"));
export const hasData = (path: string): boolean => existsSync(dataPath(path));
export const unescapeHtml = (text: string) => text.replaceAll("&#39;", "'").replaceAll("&#34;", '"').replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
/** What a reader reads. Tags leave no trace: spans only keep words on one line. */
export const textOf = (html: string): string => unescapeHtml(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ");
export const mainOf = (html: string): string => /<main\b[^>]*>([\s\S]*)<\/main>/.exec(html)?.[1] ?? "";

export const LANGS = ["en", "ja"] as const;
export type Lang = (typeof LANGS)[number];
/** Those that are switched on. The four others can not be switched off (tests/dist/pages.test.ts names them). */
export { TOOLS };

// --- the figures, from data/ and without the site's own code ---------------------------

export interface Thing { id: string; name: Record<Lang, string>; share: Record<Lang, number>; changes: Month[]; at: Map<Month, number> }
const points = (id: string): Map<Month, number> => new Map((data(`series/${id}.json`).points as Point[]).filter(([, value]) => value !== null).map(([month, value]) => [month, value!]));
export function figures() {
  const things: Thing[] = readdirSync(dataPath("things")).map((name) => { const { id, name: words, share, marks, JP } = data(`things/${name}`) as ThingFile;
    return { id, name: words, share: { en: share.en[0] / share.en[1], ja: share.ja[0] / share.ja[1] }, changes: marks.filter(({ kind }) => kind === "definition").map(({ month }) => month), at: new Map(JP.prices.flatMap(([month, value]) => (value === null ? [] : [[month, value]]))) }; });
  const cpi = data("cpi.json") as CpiFile, rate = points("jp.boj.usdjpy"), index = points(cpi.all), groups = cpi.groups.map(({ id, name, series }) => ({ id, name, at: points(series) }));
  /** The newest month for which everything a page shows is there. */
  const last = [...things.map(({ at }) => [...at.keys()].sort().at(-1)!), [...rate.keys()].sort().at(-1)!, [...index.keys()].sort().at(-1)!].sort()[0]!;
  const months: Month[] = []; for (let y = 2019; ; y++) { for (let m = 1; m <= 12; m++) { const month = `${y}-${String(m).padStart(2, "0")}`; if (month > last) return { things, rate, index, groups, last, months }; months.push(month); } }
}
export const yearBefore = (month: Month): Month => `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;
/** Per cent, with its sign, and none for a zero: "+14%", "−5.2%". */
export const signed = (percent: number, digits = 0): string => { const size = Math.abs(percent).toFixed(digits); return `${Number(size) === 0 ? "" : percent < 0 ? "−" : "+"}${size}%`; };
export const yen = (amount: number, lang: Lang): string => { const digits = String(Math.round(amount)).replace(/\B(?=(\d{3})+$)/g, ","); return lang === "ja" ? `${digits}円` : `¥${digits}`; };
/** All pages after the language. */
export const paths = (months: Month[]): string[] => ["", "prices/", "tools/", ...TOOLS.map((name) => `tools/${name}/`), "reports/", ...months.filter((month) => month >= "2020-01").map((month) => `reports/${month}/`), "about/", "about/how-built/"];
