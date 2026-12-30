// Japan's consumer price index by group, from e-Stat: one file with every month since 1970, 280 kB. One request a run.
// What the file is like: fixtures/cpi/README.md. Everything is found by its code and compared with our own list.
import type { Month, Point } from "../contract.ts";
import type { CpiColumn } from "../cpi-list.ts";
import { monthAfter } from "../derive.ts";
import { fetchBytes } from "../http.ts";
import { quote } from "../xlsx.ts";

const ADDRESS = "https://www.e-stat.go.jp/stat-search/file-download?statInfId=000040482943&fileKind=1";
const MAX_BYTES = 2_000_000;
export const CPI_FIRST_MONTH: Month = "1970-01";
type Column = Pick<CpiColumn, "code" | "name" | "weight">;

/** Each column from January 1970 to its newest month, by its code. */
export async function fetchCpi(columns: Column[], fetchImpl?: typeof fetch): Promise<Map<string, Point[]>> {
  return parseCpi(await fetchBytes(ADDRESS, { maxBytes: MAX_BYTES }, fetchImpl), columns);
}

export function parseCpi(file: Uint8Array, columns: Column[]): Map<string, Point[]> {
  const text = new TextDecoder("shift_jis", { fatal: true }).decode(file);
  if (!text.endsWith("\r\n")) throw new Error("the index file is cut short");
  const rows = text.slice(0, -2).split("\r\n").map((line) => line.split(","));
  const headed = (words: string): string[] => rows.find(([first]) => first?.startsWith(words)) ?? fail(`the index file has no row headed ${words}`);
  const names = headed("類・品目"), codes = headed("類・品目符号"), weights = headed("ウエイト１万分比");
  const months = rows.filter(([first]) => /^\d{6}$/.test(first ?? ""));
  if (months.length === 0 || rows.indexOf(months[0]!) + months.length !== rows.length) fail("the months of the index file are not one block at its end");

  return new Map(columns.map(({ code, name, weight }): [string, Point[]] => {
    const at = codes.indexOf(code);
    if (at < 0 || codes.lastIndexOf(code) !== at) fail(`the index file has not one column ${code}`);
    if (names[at] !== name) fail(`index ${code}: its name is ${quote(names[at] ?? "")}, not as we know it`);
    if (weights[at] !== String(weight)) fail(`index ${code}: its weight is ${quote(weights[at] ?? "")}, and we hold ${weight}`);
    let due = CPI_FIRST_MONTH;
    const points = months.map((row): Point => {
      const month = `${row[0]!.slice(0, 4)}-${row[0]!.slice(4)}`, value = row[at] ?? "";
      if (month !== due) fail(`${due} is missing from the index file: ${month} stands in its place`);
      if (row.length !== codes.length || !/^\d{1,3}\.\d$/.test(value)) fail(`${month}: index ${code}: ${quote(value)} is not a figure`);
      due = monthAfter(due);
      return [month, Number(value)];
    });
    return [code, points];
  }));
}

function fail(what: string): never {
  throw new Error(what);
}
