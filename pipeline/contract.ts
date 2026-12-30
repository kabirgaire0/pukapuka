// The data contract, version 1: the shapes of the static files under data/.
//
// Spec: coordination/scope-proposal.md, Appendix A, as amended by
// coordination/plans/2026-12-30-spikes-and-first-slice.md
// ("What this plan adds to the data contract").
// The contract changes only through the master, with a new version number
// (Appendix A, rule 7). pipeline/validate.ts enforces what is written here.

export const CONTRACT_VERSION = 1;

/** History starts here. "Since 2019" means against the mean of the twelve months of 2019. */
export const HISTORY_START: Month = "2019-01";

/** A month, written "YYYY-MM". */
export type Month = string;

/**
 * One month of a series, in the provider's own unit and currency.
 * `null` means there is no official figure; nothing is interpolated.
 * A third element "p" marks a value its source calls preliminary.
 */
export type Point = [Month, number | null] | [Month, number, "p"];

export type Country = "JP" | "US";

/** data/series/<id>.json: the published values of one series. */
export interface SeriesFile {
  contract: 1;
  id: string;
  unit: string;
  frequency: "M";
  /** One entry for every month from 2019-01 to `period.last`, in order. */
  points: Point[];
  source: string;
  source_id: string;
  /** `last` is the newest month that has a value, so a series never ends on `null`. */
  period: { first: Month; last: Month };
  /** The time (UTC) of the run that last changed the points. */
  fetched_at: string;
  /** The module that fetched the values, as a path from the root of app/. */
  pipeline: string;
}

export interface Words { en: string; ja: string }

/** Something a reader must know about a month: the provider changed what it measures, or a tax changed. */
export interface SeriesEvent {
  month: Month;
  /** The last month it holds for, where it has an end: a discount that stops again. */
  until?: Month;
  /** "wording": only the survey's words changed, not what it prices; no page marks it. "support": the state pays a part of the price. */
  kind: "definition" | "wording" | "tax" | "support";
  note: Words;
  /** The page a reader can check it on. */
  source: string;
}

/** The fields of a registry row that a person writes. They live in pipeline/series-list.ts. */
interface HandWritten {
  /** Ours, stable and never reused. */
  id: string;
  kind: "published" | "derived";
  country: Country;
  source: string;
  /** The provider's own identifier; where it has no single one, the parts that name the series. */
  source_id: string;
  /** The address the page links to. */
  source_url: string;
  /** How it is fetched. */
  route: string;
  /** The second route the audit compares with, or null. */
  check_route: string | null;
  /** Where two official copies of a series exist, the one we follow is the reference. */
  reference: boolean;
  unit: string;
  /** Digits after the point as the provider prints them: a JSON number drops trailing zeros (2.320 becomes 2.32). */
  decimals: number;
  frequency: "M";
  /** One seasonal basis for both countries (Appendix A, rule 12). */
  seasonal_basis: "not adjusted";
  place: string;
  /** The provider's terms. */
  licence: string;
  /** The source line the licence asks for. */
  credit: string;
  /** Any change of definition, with its date; may be empty. */
  notes: string;
  /** May be empty. */
  events: SeriesEvent[];
  /** The provider's own description of the item, copied by hand with its date, or null. */
  specification: { text: string; as_of: string } | null;
  /** The fence for the range check: lowest and highest value we accept, ends included. */
  range: [number, number];
  /** Per cent: how far a month may lie from the last value before it. Beyond it the run stops until a person has read the figure. */
  max_step: number;
  /** Left out, `max_step` is in per cent of the value before. "points": for a rate, which is itself in per cent and may be close to 0. */
  step_in?: "points";
  /** How many stored months one run may change. Beyond it the run stops, as above. */
  max_revised: number;
}

/** One entry of SERIES: the hand-written half of a registry row, and how the series is fetched. */
export interface SeriesDef extends HandWritten {
  /**
   * Months a person has looked at after the run stopped. "withdrawn": the provider took the figure back, so the
   * month may lose its value. "jump": the figure is right although it lies further off than `max_step`. Each
   * excuses its own month only. A working note: it stays out of the registry.
   */
  known: { month: Month; reason: "withdrawn" | "jump"; note: string }[];
  /** The first month, where it is not 2019-01. */
  first?: Month;
  fetch:
    | { via: "bls"; seriesId: string }
    | { via: "estat-rps"; itemCode: string }
    | { via: "boj"; code: string }
    | { via: "cpi"; code: string };
  /** Both only when `kind` is "derived", as in the registry row. */
  formula?: string;
  inputs?: string[];
}

/** One row of data/registry.json: the hand-written fields and what the run adds. */
export interface RegistryRow extends HandWritten {
  first_period: Month;
  last_period: Month;
  /** The provider's publication date for the newest figure ("YYYY-MM-DD"), or null. */
  released: string | null;
  /** The time (UTC) of the run that first fetched the newest figure. */
  first_seen: string;
  /** When the newest values were fetched (UTC). */
  fetched_at: string;
  /** Only on a row whose kind is "derived". */
  formula?: string;
  /** Only on a row whose kind is "derived": the ids of the series the formula reads. */
  inputs?: string[];
}

/** data/registry.json: one row per series; also the single source for the credits. */
export interface RegistryFile {
  contract: 1;
  series: RegistryRow[];
}

/** data/seed/<series-id>.json: months read once from files the scheduled job cannot read. No run changes them. */
export interface SeedFile {
  contract: 1;
  id: string;
  /** As on our list, so that months read for one item can never start the line of another. */
  source_id: string;
  points: Point[];
  /** The file each month was read from: one entry for each point, in the same order. `listed` is the date the listing shows. */
  files: { month: Month; /** The last month taken from this file, where it holds more than one. */ through?: Month; url: string; listed: string; sha256: string }[];
  read_with: string;
  /** UTC. */
  read_at: string;
  /** The second table the months were compared with, and how many agree. */
  checked_against: string;
}

/** The ten main groups of Japan's price index and of the household survey, by the same names. */
export const GROUPS = ["food", "housing", "utilities", "furniture", "clothes", "health", "transport", "education", "leisure", "other"] as const;
export type Group = (typeof GROUPS)[number];

/** What one thing costs in one country. `prices` is what a page shows; the published figures stand in series/<series>.json. */
export interface ThingPrices {
  series: string;
  /** Published figure × factor = price of the amount. A second entry where the survey itself changed the quantity. */
  to_amount: { from: Month; factor: number }[];
  /** For the amount, in the country's money, rounded to 5 digits. Every month from 2019-01 on; null is no figure. */
  prices: Point[];
}

/** data/things/<id>.json: one of the things of daily life, ready for a page. */
export interface ThingFile {
  contract: 1;
  id: string;
  group: "kitchen" | "meat" | "fresh" | "treats" | "energy";
  name: Words;
  /** What the prices are for, in the words of each language. */
  amount: Words;
  /** The part of a price that a language shows: eggs are priced for 12, and Japanese pages show 10 of them: [10, 12]. */
  share: { en: [number, number]; ja: [number, number] };
  /** "good": the same product. "fair": the same use, another type or pack. "poor": really different, and the page says so. */
  match: "good" | "fair" | "poor";
  /** How the two countries' products differ. */
  note: Words;
  /** What a chart of Japan's price marks: the events of its series, without "wording". */
  marks: SeriesEvent[];
  JP: ThingPrices;
  US: ThingPrices;
}

/** data/cpi.json: how the thirteen index series belong together. Their points stand in series/<id>.json, from 1970-01. */
export interface CpiFile {
  contract: 1;
  base: string;
  all: string;
  /** In the order of GROUPS. `weight`: parts of 10,000 of the average household's spending. */
  groups: { id: Group; name: Words; weight: number; series: string }[];
  /** Without the rent that owners would pay to themselves: for a person's own inflation. */
  paid: { all: string; housing: string; housing_weight: number };
}

/** What an average household spends, yen a month. */
export interface Spending { people: number; total: number; groups: Record<Group, number> }

/** data/spending.json: the household survey, one full year; a person enters it once a year. */
export interface SpendingFile {
  contract: 1;
  year: number;
  source: string;
  source_url: string;
  read_on: string;
  credit: string;
  two_or_more: Spending;
  alone: Spending;
}

/**
 * data/corrections.json: every figure an office changed after we had it. The list only grows. A figure that came late
 * is not one. `noticed` is the day (UTC) of the run that found it.
 */
export interface CorrectionsFile { contract: 1; corrections: Correction[] }
export type Correction =
  /** `to` is null where the office took the figure back. */
  | { kind: "figure"; series: string; month: Month; from: number; to: number | null; noticed: string }
  /** The whole series was put on a new base, such as from "2025 = 100" to "2030 = 100": no figure was wrong. */
  | { kind: "base"; series: string; from: string; to: string; noticed: string };

/** One month whose stored value a later run replaced with the provider's new one. */
export interface Revision {
  series: string;
  month: Month;
  from: number | null;
  to: number | null;
}

/** data/build.json: written only by a run that changed a value. */
export interface BuildFile {
  contract: 1;
  /** The time (UTC) of the run that last changed any value. */
  data_changed_at: string;
  /** The ids of the series whose points that run changed. */
  changed: string[];
  revised: Revision[];
  checks: { schema: "pass"; range: "pass"; no_month_lost: "pass" };
  /**
   * The offices that gave the newest runs no answer, each with the day (UTC) of the first such run: their stored figures
   * stayed as they were. Empty when all answered. Only the US office can stand here; without a Japanese one the run stops.
   */
  no_answer: { source: string; since: string }[];
}
