// What the tools need of app/data/, read once at the build.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CpiFile, SeriesFile, SpendingFile } from "../../pipeline/contract.ts";
import type { Figures } from "./tools.ts";

const read = <T>(path: string): T => JSON.parse(readFileSync(join(process.env.DATA_DIR ?? "data", path), "utf8")) as T;
/** Twenty years back, and the month they are counted from. */
const MONTHS = 20 * 12 + 1;

export function readFigures(): Figures {
  const cpi = read<CpiFile>("cpi.json"), spending = read<SpendingFile>("spending.json"), series = (id: string) => read<SeriesFile>(`series/${id}.json`).points;
  const all = series(cpi.paid.all).slice(-MONTHS), months = all.map(([month]) => month);
  const index = (id: string) => { const at = new Map(series(id).map(([month, value]) => [month, value])); return months.map((month) => at.get(month) ?? null); };
  const groups = cpi.groups.map(({ id, series: of }) => ({ id, index: index(id === "housing" ? cpi.paid.housing : of) }));
  if (groups.some(({ index }) => index.at(-1) === null)) throw new Error("cpi.json: a group has no figure for the newest month of all items");
  const [month, percent] = series("jp.boj.deposit").at(-1)!;
  if (percent === null) throw new Error("jp.boj.deposit: the last point is empty");
  return { months, all: all.map(([, value]) => value), groups, spending: { year: spending.year, alone: { ...spending.alone.groups }, two_or_more: { ...spending.two_or_more.groups } }, deposit: { percent, month } };
}
