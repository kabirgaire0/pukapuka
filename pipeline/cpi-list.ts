// CPI: the thirteen columns of Japan's price index that we read, and how they belong together.
// pipeline/run.ts writes data/cpi.json from it; the points stand in data/series/<id>.json.
import type { CpiFile, Group, Words } from "./contract.ts";
import { CONTRACT_VERSION } from "./contract.ts";

/** One column of the office's file. `name` and `weight` are the file's own: with another one the run stops, because the index has a new base or the column holds something else. */
export interface CpiColumn { id: string; code: string; name: string; weight: number; words: Words; max_step: number }

const group = (id: Group, code: string, name: string, weight: number, words: Words, max_step: number): CpiColumn & { group: Group } =>
  ({ group: id, id: `jp.cpi.${id}`, code, name, weight, words, max_step });

/** `max_step` holds for every month since 1970: the largest real step stands behind each. */
const GROUP_COLUMNS = [
  group("food", "0002", "食料", 2754, { en: "Food", ja: "食料" }, 10), // 7.4%, 1974-01
  group("housing", "0045", "住居", 2182, { en: "Housing", ja: "住居" }, 4), // 2.8%, 1973-12
  group("utilities", "0054", "光熱・水道", 698, { en: "Electricity, gas and water", ja: "光熱・水道" }, 25), // 20.5%, 1980-04
  group("furniture", "0060", "家具・家事用品", 372, { en: "Furniture and household goods", ja: "家具・家事用品" }, 9), // 6.9%, 1974-01
  group("clothes", "0082", "被服及び履物", 299, { en: "Clothes and shoes", ja: "被服及び履物" }, 15), // 11.8%, 1983-09
  group("health", "0107", "保健医療", 466, { en: "Health", ja: "保健医療" }, 16), // 12.8%, 1974-02
  group("transport", "0111", "交通・通信", 1444, { en: "Transport and phone", ja: "交通・通信" }, 11), // 8.6%, 1976-12
  group("education", "0118", "教育", 311, { en: "Education", ja: "教育" }, 21), // 17.2%, 1975-04
  group("leisure", "0122", "教養娯楽", 906, { en: "Leisure and culture", ja: "教養娯楽" }, 8), // 6.2%, 1974-07
  group("other", "0145", "諸雑費", 570, { en: "Other", ja: "諸雑費" }, 18), // 14.9%, 1976-01
];
const ALL: CpiColumn = { id: "jp.cpi.all", code: "0001", name: "総合", weight: 10000, words: { en: "All items", ja: "総合" }, max_step: 6 }; // 4.0%, 1974-01
const PAID: CpiColumn = { id: "jp.cpi.paid", code: "0163", name: "持家の帰属家賃を除く総合", weight: 8366, words: { en: "All items, without the rent that owners would pay to themselves", ja: "持家の帰属家賃を除く総合" }, max_step: 6 }; // 4.3%, 1974-01
const HOUSING_PAID: CpiColumn = { id: "jp.cpi.housing-paid", code: "0164", name: "持家の帰属家賃を除く住居", weight: 548, words: { en: "Housing, without the rent that owners would pay to themselves", ja: "持家の帰属家賃を除く住居" }, max_step: 7 }; // 5.3%, 1973-12

export const CPI_SERIES: CpiColumn[] = [ALL, ...GROUP_COLUMNS, PAID, HOUSING_PAID];
export const CPI = { base: "2025 = 100", all: ALL, groups: GROUP_COLUMNS, paid: PAID, housingPaid: HOUSING_PAID };

export const cpiFile = (): CpiFile => ({
  contract: CONTRACT_VERSION,
  base: CPI.base,
  all: ALL.id,
  groups: GROUP_COLUMNS.map(({ group: id, words, weight, id: series }) => ({ id, name: words, weight, series })),
  paid: { all: PAID.id, housing: HOUSING_PAID.id, housing_weight: HOUSING_PAID.weight },
});
