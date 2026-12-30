// The figures the pages and their scripts work with. lib/load.ts makes it from data/ at build time; the browser gets it
// as the module "virtual:site" (astro.config.mjs). All lists run along `months`; null is no official figure.
import type { Group, Month } from "../../pipeline/contract.ts";

export interface Thing {
  name: { en: string; ja: string };
  amount: { en: string; ja: string };
  note: { en: string; ja: string };
  /** The part of a price each language shows: 10/12 for eggs in Japanese. */
  share: { en: number; ja: number };
  /** The US product is not of the same kind, and the page says so. */
  unlike: boolean;
  /** Months from which the survey prices another product, pack or amount. */
  changes: Month[];
  /** Months whose price holds a government discount: first and last. Only for the energy bills. */
  support: [Month, Month][];
  JP: (number | null)[];
  US: (number | null)[];
}
export interface Site {
  months: Month[];
  things: Record<string, Thing>;
  /** Yen for a dollar, the month's average. */
  rate: number[];
  /** Per cent a year by which Japan's prices rose in the last ten years. */
  tenYears: number;
  /** Whether the page may say that US prices are before sales tax (lib/unread.ts). */
  taxesTold: boolean;
  /** When the next prices come out, or null while the office's date is not known to us. */
  next: { month: Month; date: string } | null;
}
/** Change of Japan's price index on a year before, in per cent, for each of `months`: for the reports, at build only. */
export interface Index { /** What an office corrected after a report was made: a line for the report of `month`. */ mended: { month: Month; line: { en: string; ja: string } }[]; all: number[]; groups: { id: Group; name: { en: string; ja: string }; by: number[] }[] }
