// The one place that reads data/ for the pages: DATA_DIR, or data/ when it is not set. Runs at build only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CorrectionsFile, CpiFile, Month, Point, SeriesFile, ThingFile } from "../../pipeline/contract.ts";
import type { Index, Site, Thing } from "./site-data.ts";
import { said, told } from "./unread.ts";
import { LANGS, words, type Lang } from "./words.ts";

const read = <T>(path: string): T => JSON.parse(readFileSync(join(process.env.DATA_DIR ?? "data", path), "utf8")) as T;
export const readSeries = (id: string): Point[] => read<SeriesFile>(`series/${id}.json`).points;
export const readCpi = (): CpiFile => read<CpiFile>("cpi.json");

/** In the order of the shelf. */
const ORDER = ["eggs", "milk", "bread", "petrol", "rice", "spaghetti", "flour", "butter", "cheese", "sugar", "chicken", "beef", "bacon", "coffee", "chips", "beer", "bananas", "potatoes", "tomatoes", "electricity", "gas"];
/** The days Japan's prices come out, from the statistics office's calendar, copied by hand
    (https://www.e-stat.go.jp/release-calendar/statistics/00200571). A month that is missing is not announced. */
const OUT: Record<Month, string> = { "2026-12": "2027-01-22", "2027-01": "2027-02-19", "2027-02": "2027-03-19" };

const after = (month: Month, by = 1): Month => { const n = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + by; return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`; };
const lastOf = (points: Point[]): Month => points.findLast(([, value]) => value !== null)![0];
const along = (months: Month[], points: Point[]): (number | null)[] => { const by = new Map(points.map(([month, value]) => [month, value])); return months.map((month) => by.get(month) ?? null); };
const whole = (what: string, months: Month[], values: (number | null)[]): number[] => values.map((value, i) => { if (value === null) throw new Error(`load: ${what} has no figure for ${months[i]}`); return value; });

/** The lines for reports that were made before an office corrected a figure in them: the month's own, and the one a year later. */
export function mendedIn(file: CorrectionsFile, files: ThingFile[], cpi: CpiFile, last: Month): Index["mended"] {
  const nameOf = (series: string, month: Month, lang: Lang): { name: string; show(n: number): string } | null => {
    const w = words(lang), thing = files.find((one) => one.JP.series === series), plain = (n: number) => n.toLocaleString("en", { maximumFractionDigits: 2 });
    if (thing) { const factor = thing.JP.to_amount.findLast(({ from }) => from <= month)!.factor, [part, of] = thing.share[lang]; return { name: `${thing.name[lang]}${w.t(", ", " ")}${thing.amount[lang]}`, show: (n) => w.yen((n * factor * part) / of) }; }
    if (series === "jp.boj.usdjpy") return { name: w.t("a dollar", "1ドル"), show: (n) => w.t(`¥${plain(n)}`, `${plain(n)}円`) };
    if (series === cpi.all) return { name: w.t("the index of all prices", "物価全体の指数"), show: plain };
    const group = cpi.groups.find((one) => one.series === series);
    return group ? { name: w.t(`the price index of ${group.name.en.toLowerCase()}`, `${group.name.ja}の物価指数`), show: plain } : null;
  };
  return file.corrections.flatMap((one) => {
    if (one.kind !== "figure") return [];
    const line = (lang: Lang): string | null => {
      const { t, day, monthName } = words(lang), what = nameOf(one.series, one.month, lang); if (!what) return null;
      return t(`Corrected on ${day(one.noticed)}: ${what.name}, ${monthName(one.month)}: ${what.show(one.from)}, ${one.to === null ? "withdrawn by the office" : `now ${what.show(one.to)}`}.`, `${day(one.noticed)}に訂正：${monthName(one.month)}の${what.name}、${what.show(one.from)}${one.to === null ? "は公表元が取り下げ" : `から${what.show(one.to)}に`}。`);
    };
    const [ja, en] = LANGS.map(line); if (!ja || !en) return [];
    // A month's prices are out by the 22nd of the next one: a later report was already made with the right figure.
    return [one.month, after(one.month, 12)].filter((month, i) => month <= last && (i === 0 || one.noticed > `${after(month)}-22`)).map((month) => ({ month, line: { en, ja } }));
  });
}

export function load(): { site: Site; index: Index } {
  const files = ORDER.map((id) => read<ThingFile>(`things/${id}.json`)), rate = readSeries("jp.boj.usdjpy"), cpi = readCpi(), all = readSeries(cpi.all);
  // The site moves to a new month when every price in Japan, the index and the rate have it: a thing left behind would count as nothing in a sum.
  const last = [...files.map((file) => lastOf(file.JP.prices)), lastOf(rate), lastOf(all), ...cpi.groups.map(({ series }) => lastOf(readSeries(series)))].sort()[0]!;
  const months: Month[] = ["2019-01"]; while (months.at(-1)! < last) months.push(after(months.at(-1)!));

  const thing = (file: ThingFile): Thing => {
    const marks = file.marks.filter(({ month }) => month <= last);
    return {
      name: file.name, amount: file.amount, note: { en: said(file.note.en, "en"), ja: said(file.note.ja, "ja") }, share: { en: file.share.en[0] / file.share.en[1], ja: file.share.ja[0] / file.share.ja[1] }, unlike: file.match !== "good",
      changes: marks.filter(({ kind }) => kind === "definition").map(({ month }) => month),
      support: (told("energy-discount") ? marks : []).filter(({ kind }) => kind === "support").map(({ month, until }) => [month, until ?? "9999-12"]),
      JP: along(months, file.JP.prices), US: along(months, file.US.prices),
    };
  };
  const yearly = (series: string): number[] => {
    const points = readSeries(series), now = whole(series, months, along(months, points)), before = months.map((month) => after(month, -12));
    return whole(series, before, along(before, points)).map((was, i) => (now[i]! / was - 1) * 100);
  };
  const then = after(last, -120), [was, now] = whole(cpi.all, [then, last], along([then, last], all)), next = after(last);
  return {
    site: {
      months, things: Object.fromEntries(files.map((file) => [file.id, thing(file)])), rate: whole("the rate", months, along(months, rate)),
      tenYears: ((now! / was!) ** 0.1 - 1) * 100, taxesTold: told("us-food-tax"), next: OUT[next] ? { month: next, date: OUT[next] } : null,
    },
    index: { mended: mendedIn(read<CorrectionsFile>("corrections.json"), files, cpi, last), all: yearly(cpi.all), groups: cpi.groups.map(({ id, name, series }) => ({ id, name, by: yearly(series) })) },
  };
}
/** Read once for a build. */
let kept: ReturnType<typeof load> | undefined;
export const loaded = (): ReturnType<typeof load> => (kept ??= load());
