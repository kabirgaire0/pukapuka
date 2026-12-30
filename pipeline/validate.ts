// Every check a data file must pass. Each function returns a list of errors; an empty
// list means valid. Every message begins with the month or the key it is about.
//
// Written by hand, with no schema library: the pipeline has no dependency. Each object is
// checked for its exact set of keys, so a key the contract does not name is an error.
// A rule that compares two fields runs only when every field is right by itself.
import type { BuildFile, CorrectionsFile, Country, CpiFile, Month, Point, RegistryFile, RegistryRow, SeedFile, SeriesDef, SeriesFile, Spending, SpendingFile, ThingFile } from "./contract.ts";
import { CONTRACT_VERSION, GROUPS, HISTORY_START } from "./contract.ts";
import { SERIES } from "./series-list.ts";

/** Looks at one value and adds a message for whatever is wrong with it. `at` is the value's key. */
type Check = (value: unknown, at: string, out: string[]) => void;
type Fields = Record<string, Check>;

// --- single values -----------------------------------------------------------------

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isWritten = (value: unknown, pattern: RegExp): value is string => typeof value === "string" && pattern.test(value);
const isMonth = (value: unknown): value is Month => isWritten(value, /^\d{4}-(0[1-9]|1[0-2])$/);

/** The base of an index, which is also the unit of its series. */
export const isBase = (value: unknown): value is string => isWritten(value, /^\d{4} = 100$/);

/** 2026-02-30 is written like a date and is none: a real instant survives being read and written again. */
function isTime(value: unknown): boolean {
  if (!isWritten(value, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/)) return false;
  const time = new Date(value);
  return !Number.isNaN(time.getTime()) && time.toISOString() === value.replace("Z", ".000Z");
}
const isDate = (value: unknown): boolean => typeof value === "string" && isTime(`${value}T00:00:00Z`);

const must = (what: string, holds: (value: unknown) => boolean): Check => (value, at, out) => {
  if (!holds(value)) out.push(`${at}: ${what}`);
};
const oneOf = (...wanted: string[]): Check =>
  must(`must be ${wanted.map((w) => JSON.stringify(w)).join(" or ")}`, (v) => wanted.some((w) => w === v));
const ours = (wanted: string): Check => must(`must be ours, ${JSON.stringify(wanted)}`, (v) => v === wanted);
const orNull = (check: Check): Check => (value, at, out) => {
  if (value !== null) check(value, at, out);
};
/** For a value that cannot be checked because another key, already reported, is wrong. */
const unchecked: Check = () => {};

const contract = must(`must be ${CONTRACT_VERSION}`, (v) => v === CONTRACT_VERSION);
const ourId = must("must be one of our ids: small letters and digits, joined by dots or hyphens", (v) =>
  isWritten(v, /^[a-z0-9]+([.-][a-z0-9]+)*$/));
const text = must("must be text, and not empty", (v) => typeof v === "string" && v.trim() !== "");
const month = must("must be a month, written YYYY-MM", isMonth);
const date = must("must be a real date, written YYYY-MM-DD", isDate);
const time = must("must be a time in UTC, written YYYY-MM-DDTHH:MM:SSZ", isTime);
const address = must("must be an https address", (v) => isWritten(v, /^https:\/\/[^\s"'<>]+$/));
const figure = must("must be a number or null", (v) => v === null || isNumber(v));

// --- objects and lists -------------------------------------------------------------

/** An object with exactly these keys, each passing its own check. Only an optional key may be left out. */
function object(fields: Fields, optional: Fields = {}): Check {
  const known: Fields = { ...fields, ...optional };
  return (value, at, out) => {
    if (!isObject(value)) {
      out.push(`${at || "file"}: must be an object`);
      return;
    }
    const inside = (key: string) => (at === "" ? key : `${at}.${key}`);
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(known, key)) out.push(`${inside(key)}: unknown key`);
    }
    for (const [key, check] of Object.entries(known)) {
      if (Object.hasOwn(value, key)) check(value[key], inside(key), out);
      else if (!Object.hasOwn(optional, key)) out.push(`${inside(key)}: missing`);
    }
  };
}

function list(each: Check): Check {
  return (value, at, out) => {
    if (!Array.isArray(value)) out.push(`${at}: must be a list`);
    else value.forEach((entry, i) => each(entry, `${at}[${i}]`, out));
  };
}

const inBothLanguages = object({ en: text, ja: text });

// --- points ------------------------------------------------------------------------

/** What a series says about its own figures: lowest and highest value, and digits after the point. */
type Fence = Pick<SeriesDef, "range" | "decimals"> & { first?: Month };
const fenceOf = ({ range, decimals, first_period }: RegistryRow): Fence => ({ range, decimals, first: first_period });

/** A month as a count of months, so that months can be compared and stepped. */
const toIndex = (m: Month): number => Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1;
const toMonth = (index: number): Month => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;

/** In a file with one list of points the month alone says where; in an item the country's key comes first. */
const inPoints = (at: string, m: Month): string => (at === "points" ? m : `${at}: ${m}`);

/** One entry for every month from the series' first on, in order: an official figure inside the fence, or null. */
function everyMonth({ range: [lowest, highest], decimals, first = HISTORY_START }: Fence): Check {
  return (value, at, out) => {
    if (!Array.isArray(value)) {
      out.push(`${at}: must be a list`);
      return;
    }
    if (value.length === 0) out.push(`${inPoints(at, first)}: missing`);
    let expected = toIndex(first);
    for (const [i, point] of value.entries()) {
      if (!Array.isArray(point) || (point.length !== 2 && point.length !== 3)) {
        out.push(`${at}[${i}]: must be [month, value] or [month, value, "p"]`);
        expected += 1;
        continue;
      }
      const [m, v, mark] = point as unknown[];
      if (!isMonth(m)) {
        out.push(`${at}[${i}]: the month must be written YYYY-MM`);
        expected += 1;
        continue;
      }
      const say = (what: string) => out.push(`${inPoints(at, m)}: ${what}`);

      const gap = toIndex(m) - expected;
      if (gap < 0) say("out of order or repeated");
      if (gap === 1) out.push(`${inPoints(at, toMonth(expected))}: missing`);
      if (gap > 1) out.push(`${inPoints(at, toMonth(expected))}: missing (${gap} months are missing before ${m})`);
      expected = Math.max(expected, toIndex(m) + 1);

      if (isNumber(v)) {
        if (v < lowest || v > highest) say(`${v} is outside the range ${lowest} to ${highest}`);
        if (Number(v.toFixed(decimals)) !== v) say(`${v} has more digits after the point than the provider prints (${decimals})`);
      } else if (v !== null) {
        say("the value must be a number or null");
      }
      if (point.length === 3 && mark !== "p") say('the only mark is "p"');
      else if (point.length === 3 && v === null) say("the mark p needs a value");
    }
  };
}

/** The points of a whole series: its newest month has a value, and is `last` where `last` is given. */
function wholeSeries(fence: Fence, last?: Month): Check {
  const months = everyMonth(fence);
  return (value, at, out) => {
    const before = out.length;
    months(value, at, out);
    if (out.length > before) return;
    const [newest, v] = (value as Point[]).at(-1)!;
    if (v === null) out.push(`${inPoints(at, newest)}: a series cannot end on null`);
    if (last !== undefined && newest !== last) out.push(`${at}: must end at ${last}, the registry's last_period`);
  };
}

// --- the files ---------------------------------------------------------------------

export function validateSeries(file: unknown, def: SeriesDef): string[] {
  const out: string[] = [];
  object({
    contract,
    id: ours(def.id),
    unit: ours(def.unit),
    frequency: ours(def.frequency),
    points: wholeSeries(def),
    source: ours(def.source),
    source_id: ours(def.source_id),
    period: object({ first: ours(def.first ?? HISTORY_START), last: month }),
    fetched_at: time,
    pipeline: must("must name one of our modules, such as pipeline/sources/bls.ts", (v) =>
      isWritten(v, /^pipeline\/[a-z0-9/-]+\.ts$/)),
  })(file, "", out);
  if (out.length > 0) return out;

  const { points, period } = file as SeriesFile;
  const newest = points.at(-1)![0];
  if (period.last !== newest) out.push(`period.last: must be ${newest}, the last month of points`);
  return out;
}

const event: Check = (value, at, out) => {
  const before = out.length;
  object({ month, kind: oneOf("definition", "wording", "tax", "support"), note: inBothLanguages, source: address }, { until: month })(value, at, out);
  if (out.length > before) return;
  const { month: from, until } = value as { month: Month; until?: Month };
  if (until !== undefined && until < from) out.push(`${at}.until: must not lie before ${from}`);
};

const publishedRow: Fields = {
  id: ourId,
  kind: oneOf("published", "derived"),
  country: oneOf("JP", "US"),
  source: text,
  source_id: text,
  source_url: address,
  route: text,
  check_route: orNull(text),
  reference: must("must be true or false", (v) => typeof v === "boolean"),
  unit: text,
  decimals: must("must be a whole number from 0 to 6", (v) => isNumber(v) && Number.isInteger(v) && v >= 0 && v <= 6),
  frequency: oneOf("M"),
  seasonal_basis: oneOf("not adjusted"),
  place: text,
  licence: text,
  credit: text,
  notes: must("must be text; it may be empty", (v) => typeof v === "string"),
  events: list(event),
  specification: orNull(object({
    text,
    as_of: must("must be a date, written YYYY-MM-DD or YYYY-MM", (v) => isDate(v) || isMonth(v)),
  })),
  range: must("must be [lowest, highest], two numbers with the lower first", (v) =>
    Array.isArray(v) && v.length === 2 && isNumber(v[0]) && isNumber(v[1]) && v[0] < v[1]),
  max_step: must("must be a number above 0, in per cent", (v) => isNumber(v) && v > 0),
  max_revised: must("must be a whole number, 0 or more", (v) => isNumber(v) && Number.isInteger(v) && v >= 0),
  first_period: month,
  last_period: month,
  released: orNull(date),
  first_seen: time,
  fetched_at: time,
};
const checkPublished = object(publishedRow, { step_in: oneOf("points") });
const checkDerived = object({ ...publishedRow, formula: text, inputs: list(ourId) }, { step_in: oneOf("points") });
const registryRow: Check = (value, at, out) =>
  (isObject(value) && value.kind === "derived" ? checkDerived : checkPublished)(value, at, out);

export function validateRegistry(file: unknown): string[] {
  const out: string[] = [];
  object({ contract, series: list(registryRow) })(file, "", out);
  if (out.length > 0) return out;

  const rows = (file as RegistryFile).series;
  const ids = rows.map((row) => row.id);
  for (const [i, row] of rows.entries()) {
    if (ids.indexOf(row.id) < i) out.push(`series[${i}].id: repeated`);
    if (row.inputs?.length === 0) out.push(`series[${i}].inputs: must name at least one series`);
    if (row.last_period < row.first_period) out.push(`series[${i}].last_period: must not lie before ${row.first_period}`);
    for (const [k, input] of (row.inputs ?? []).entries()) {
      if (!ids.includes(input)) out.push(`series[${i}].inputs[${k}]: is not in this registry`);
    }
  }
  return out;
}

const factor = must("must be a number above 0", (v) => isNumber(v) && v > 0);
const fraction = must("must be [a part, the whole], two whole numbers above 0", (v) =>
  Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n > 0) && v[0] <= v[1]);

/** The prices of a thing: for the amount, so its series' range is taken times the factors; five digits, and as long as its series. */
function pricesIn(country: Country, registry: RegistryFile): Check {
  return (value, at, out) => {
    const before = out.length;
    object({ series: ourId, to_amount: list(object({ from: month, factor })), prices: list(unchecked) })(value, at, out);
    if (out.length > before) return;
    const { series, to_amount, prices } = value as ThingFile["JP"];
    const row = registry.series.find(({ id }) => id === series);
    if (row === undefined) out.push(`${at}.series: is not in the registry`);
    else if (row.country !== country) out.push(`${at}.series: is a series of another country`);
    if (to_amount[0]?.from !== HISTORY_START) out.push(`${at}.to_amount: must begin at ${HISTORY_START}`);
    if (to_amount.some(({ from }, i) => i > 0 && from <= to_amount[i - 1]!.from)) out.push(`${at}.to_amount: must be in order of time`);
    if (out.length > before) return;
    const factors = to_amount.map((one) => one.factor), [lowest, highest] = row!.range;
    // The margin is for the rounding to five digits alone.
    const range: Fence["range"] = [lowest * Math.min(...factors) * 0.9999, highest * Math.max(...factors) * 1.0001];
    wholeSeries({ range, decimals: 12, first: row!.first_period }, row!.last_period)(prices, `${at}.prices`, out);
    for (const [m, v] of prices.filter(Array.isArray)) if (isNumber(v) && Number(v.toPrecision(5)) !== v) out.push(`${at}.prices: ${m}: ${v} has more than 5 digits`);
  };
}

export function validateThing(file: unknown, registry: RegistryFile): string[] {
  const broken = validateRegistry(registry);
  if (broken.length > 0) return broken.map((message) => `registry: ${message}`);
  const out: string[] = [];
  object({
    contract,
    id: ourId,
    group: oneOf("kitchen", "meat", "fresh", "treats", "energy"),
    name: inBothLanguages,
    amount: inBothLanguages,
    share: object({ en: fraction, ja: fraction }),
    match: oneOf("good", "fair", "poor"),
    note: inBothLanguages,
    marks: list(event),
    JP: pricesIn("JP", registry),
    US: pricesIn("US", registry),
  })(file, "", out);
  if (out.length > 0) return out;
  const { marks, JP } = file as ThingFile;
  const events = registry.series.find(({ id }) => id === JP.series)!.events.filter(({ kind }) => kind !== "wording");
  if (JSON.stringify(marks) !== JSON.stringify(events)) out.push(`marks: must be the events of ${JP.series}, without its new wordings`);
  return out;
}

const base = must('must name the base year, such as "2025 = 100"', isBase);

/** `listed`: the ids of the registry. */
export function validateCpi(file: unknown, listed: string[]): string[] {
  const out: string[] = [];
  const inRegistry = must("is not in the registry", (v) => typeof v === "string" && listed.includes(v));
  const weight = must("must be a whole number from 1 to 10000", (v) => isNumber(v) && Number.isInteger(v) && v >= 1 && v <= 10_000);
  object({
    contract,
    base,
    all: inRegistry,
    groups: list(object({ id: oneOf(...GROUPS), name: inBothLanguages, weight, series: inRegistry })),
    paid: object({ all: inRegistry, housing: inRegistry, housing_weight: weight }),
  })(file, "", out);
  if (out.length > 0) return out;
  const { groups } = file as CpiFile;
  if (groups.map(({ id }) => id).join() !== GROUPS.join()) out.push("groups: must be the ten groups, in order");
  const sum = groups.reduce((all, one) => all + one.weight, 0);
  if (Math.abs(sum - 10_000) > 5) out.push(`groups: their weights add up to ${sum}, not to 10,000`);
  return out;
}

export function validateSpending(file: unknown): string[] {
  const out: string[] = [];
  const yen = must("must be a whole number of yen", (v) => isNumber(v) && Number.isInteger(v) && v >= 0);
  const household = object({ people: factor, total: yen, groups: object(Object.fromEntries(GROUPS.map((id) => [id, yen]))) });
  object({
    contract,
    year: must("must be a year", (v) => isNumber(v) && Number.isInteger(v) && v >= 2025 && v < 2100),
    source: text,
    source_url: address,
    read_on: date,
    credit: text,
    two_or_more: household,
    alone: household,
  })(file, "", out);
  if (out.length > 0) return out;
  for (const who of ["two_or_more", "alone"] as const) {
    const { total, groups }: Spending = (file as SpendingFile)[who];
    const sum = Object.values(groups).reduce((all, one) => all + one, 0);
    if (Math.abs(sum - total) > 5) out.push(`${who}.total: is ${total}, and the ten groups add up to ${sum}`); // each group is rounded by itself
  }
  return out;
}

const checkFigure = object({ kind: oneOf("figure"), series: ourId, month, from: must("must be a number", isNumber), to: figure, noticed: date });
const checkBase = object({ kind: oneOf("base"), series: ourId, from: base, to: base, noticed: date });

/** The series are not looked up in the registry: a series may leave, and its corrections stay. */
export function validateCorrections(file: unknown): string[] {
  const out: string[] = [];
  object({ contract, corrections: list((value, at, errors) => (isObject(value) && value.kind === "base" ? checkBase : checkFigure)(value, at, errors)) })(file, "", out);
  if (out.length > 0) return out;
  const { corrections } = file as CorrectionsFile;
  for (const [i, { from, to, noticed }] of corrections.entries()) {
    if (from === to) out.push(`corrections[${i}].to: must differ from the value it replaces`);
    const before = corrections[i - 1]?.noticed ?? noticed;
    if (noticed < before) out.push(`corrections[${i}].noticed: must not lie before ${before}`);
  }
  return out;
}

const passed = oneOf("pass");

export function validateBuild(file: unknown): string[] {
  const out: string[] = [];
  object({
    contract,
    data_changed_at: time,
    changed: list(ourId),
    revised: list(object({ series: ourId, month, from: figure, to: figure })),
    checks: object({ schema: passed, range: passed, no_month_lost: passed }),
    no_answer: list(object({ source: text, since: date })),
  })(file, "", out);
  if (out.length > 0) return out;

  const { changed, revised } = file as BuildFile;
  for (const [i, id] of changed.entries()) {
    if (changed.indexOf(id) < i) out.push(`changed[${i}]: repeated`);
  }
  for (const [i, { series, from, to }] of revised.entries()) {
    if (!changed.includes(series)) out.push(`revised[${i}].series: must be among changed`);
    if (from === to) out.push(`revised[${i}].to: must differ from the value it replaces`);
  }
  return out;
}

export function validateSeed(file: unknown): string[] {
  const out: string[] = [];
  const def = isObject(file) ? SERIES.find((s) => s.id === file.id) : undefined;
  object({
    contract,
    id: must("is not on our list of series", () => def !== undefined),
    source_id: def ? ours(def.source_id) : unchecked,
    points: def ? everyMonth(def) : unchecked,
    files: list(object({
      month,
      url: address,
      listed: date,
      sha256: must("must be 64 hexadecimal digits in small letters", (v) => isWritten(v, /^[0-9a-f]{64}$/)),
    }, { through: month })),
    read_with: text,
    read_at: time,
    checked_against: text,
  })(file, "", out);
  if (out.length > 0) return out;

  const { points, files } = file as SeedFile;
  for (const point of points) {
    if (point.length === 3) out.push(`${point[0]}: a seeded month cannot be preliminary`);
  }
  const covered = files.reduce((sum, { month: from, through = from }) => sum + Math.max(toIndex(through) - toIndex(from) + 1, 0), 0);
  if (covered !== points.length) {
    out.push(`files: must be one for each month; there are files for ${covered} months, and ${points.length} months`);
    return out;
  }
  let next = 0;
  for (const [i, { month: from, through = from }] of files.entries()) {
    const m = points[next]?.[0];
    if (from !== m) out.push(`files[${i}].month: must be ${m}, the month of points[${next}]`);
    next += toIndex(through) - toIndex(from) + 1;
  }
  return out;
}

/** The months a person has looked at, in our own list. */
export function validateKnown(def: SeriesDef): string[] {
  const out: string[] = [];
  const first = def.first ?? HISTORY_START;
  const since = must(`must be a month from ${first} on, written YYYY-MM`, (v) => isMonth(v) && v >= first);
  list(object({ month: since, reason: oneOf("withdrawn", "jump"), note: text }))(def.known, "known", out);
  if (out.length > 0) return out;
  const seen = def.known.map(({ month, reason }) => `${month} ${reason}`);
  return seen.flatMap((one, i) => (seen.indexOf(one) < i ? [`known[${i}]: repeated`] : []));
}
