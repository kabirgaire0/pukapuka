// SPENDING: what an average household in Japan spends, by the ten groups. The survey comes out once a year, in February,
// as a PDF, so a person enters it here; pipeline/run.ts checks it and writes data/spending.json. README.md has the date to keep.
import type { SpendingFile } from "./contract.ts";
import { CONTRACT_VERSION } from "./contract.ts";

export const SPENDING: SpendingFile = {
  contract: CONTRACT_VERSION,
  year: 2025,
  source: "Statistics Bureau of Japan, Family Income and Expenditure Survey, 2025, summary, tables I-1-1 and II-1-2",
  source_url: "https://www.stat.go.jp/data/kakei/2025np/pdf/summary.pdf",
  read_on: "2026-12-30",
  credit: "出典：「家計調査」（総務省統計局）",
  two_or_more: {
    people: 2.87,
    total: 314_001,
    groups: { food: 94_895, housing: 18_678, utilities: 24_547, furniture: 13_068, clothes: 10_063, health: 15_863, transport: 45_730, education: 11_939, leisure: 32_125, other: 47_093 },
  },
  alone: {
    people: 1,
    total: 173_042,
    groups: { food: 49_321, housing: 21_667, utilities: 13_333, furniture: 6_120, clothes: 4_908, health: 8_754, transport: 19_334, education: 37, leisure: 21_173, other: 28_396 }, // 37 yen is no slip
  },
};
