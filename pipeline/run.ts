// One run: fetch every series on our list, check everything in memory, then write what differs
// from data/. One error in any series means nothing is written. A run that finds nothing new
// writes no file, so it commits nothing and deploys nothing. README.md says what each stop means.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { BuildFile, Correction, CorrectionsFile, Month, Point, RegistryFile, RegistryRow, Revision, SeedFile, SeriesDef, SeriesFile } from "./contract.ts";
import { CONTRACT_VERSION, HISTORY_START } from "./contract.ts";
import { lastMonth, monthAfter, valueAt } from "./derive.ts";
import { CPI_SERIES, cpiFile } from "./cpi-list.ts";
import { NoAnswer } from "./http.ts";
import { toText } from "./json.ts";
import { SERIES } from "./series-list.ts";
import { SPENDING } from "./spending.ts";
import { THINGS, thingFile } from "./thing-list.ts";
import { isBase, validateBuild, validateCorrections, validateCpi, validateKnown, validateRegistry, validateSeed, validateSeries, validateSpending, validateThing } from "./validate.ts";

export interface Sources {
  /** For each series, every month from January of `fromYear` to the newest that has a value. */
  bls(seriesIds: string[], fromYear: number, toYear: number): Promise<Map<string, Point[]>>;
  /** Only the months asked for; a month not published yet is left out. */
  tokyo(itemCode: string, from: Month, to: Month): Promise<Point[]>;
  /** One series of the Bank of Japan, every month from `from` on. */
  boj(code: string, from: Month): Promise<Point[]>;
  /** Japan's price index, every month since 1970, by the column's code. */
  cpi(): Promise<Map<string, Point[]>>;
}

const MAX_BYTES = 100_000;
const REGISTRY_MAX_BYTES = 250_000; // one row for each of some sixty series, and no page loads it
/** With a new month in Japan, this many months are read again, for corrections. Each is a listing page and its workbooks. */
const READ_AGAIN = 12;
const MODULE = { bls: "pipeline/sources/bls.ts", "estat-rps": "pipeline/sources/estat-rps.ts", boj: "pipeline/sources/boj.ts", cpi: "pipeline/sources/cpi.ts" } as const;
/** How many months the newest figure may lie behind; normally one or two. */
const BEHIND = 3;

function insist(name: string, errors: string[]): void {
  if (errors.length > 0) throw new Error(errors.map((error) => `${name}: ${error}`).join("\n"));
}

const readText = (dataDir: string, name: string): string | null =>
  existsSync(join(dataDir, name)) ? readFileSync(join(dataDir, name), "utf8") : null;

function readJson(dataDir: string, name: string): unknown {
  const text = readText(dataDir, name);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${name}: is not JSON`, { cause: error });
  }
}

type Stored = Pick<SeriesFile, "points" | "fetched_at" | "unit">;

/** An office puts its index on a new base about every five years, and a person then enters it in cpi-list.ts: every month changes, and none was wrong. */
const isRebased = (def: SeriesDef, stored: { unit?: string } | null): boolean => isBase(def.unit) && isBase(stored?.unit) && stored?.unit !== def.unit;

/** What data/ holds of a series. The words around the figures are ours and may have changed since; only the source_id must be the same, or two items would become one line. A new base may come in a new file: then the last part, the column, must be. */
function readStored(dataDir: string, def: SeriesDef): Stored | null {
  const name = `series/${def.id}.json`;
  const file = readJson(dataDir, name) as Partial<SeriesFile> | null;
  if (file === null) return null;
  const { points, fetched_at, source_id, unit = "" } = file;
  const part = (id: string | undefined) => (isRebased(def, file) ? id?.split(" / ").at(-1) : id);
  if (!Array.isArray(points) || typeof fetched_at !== "string") throw new Error(`${name}: holds no points or no time`);
  if (part(source_id) !== part(def.source_id)) throw new Error(`${name}: source_id: was made from ${JSON.stringify(source_id)}, and our list says ${JSON.stringify(def.source_id)}`);
  return { points, fetched_at, unit };
}

function readSeed(dataDir: string, def: SeriesDef): Point[] {
  const name = `seed/${def.id}.json`;
  const file = readJson(dataDir, name);
  if (file === null) return [];
  insist(name, validateSeed(file));
  const seed = file as SeedFile;
  if (seed.id !== def.id) throw new Error(`${name}: id: is ${seed.id}`);
  return seed.points;
}

/**
 * The whole history of a series: the source's answer, after the older months we hold. Japan has one file
 * a month, so a daily run asks only for the newest stored month on. When a new month is out, the last twelve
 * after the seed are read again: that is how a corrected older month is found.
 */
async function fetchHistory(def: SeriesDef, stored: Stored | null, seed: Point[], sources: Sources, thisMonth: Month, us: () => Promise<Map<string, Point[]> | NoAnswer>, cpi: () => Promise<Map<string, Point[]>>): Promise<Point[]> {
  let from = def.first ?? HISTORY_START;
  let answer: Point[];
  try {
    if (def.fetch.via === "bls") {
      const answered = await us();
      if (answered instanceof NoAnswer && stored === null) throw answered; // nothing to keep
      const found = answered instanceof NoAnswer ? stored?.points : answered.get(def.fetch.seriesId);
      if (found === undefined) throw new Error(`the answer does not hold ${def.fetch.seriesId}`);
      answer = found;
    } else if (def.fetch.via === "boj") {
      answer = await sources.boj(def.fetch.code, from);
    } else if (def.fetch.via === "cpi") {
      const found = (await cpi()).get(def.fetch.code);
      if (found === undefined) throw new Error(`the answer does not hold ${def.fetch.code}`);
      answer = found;
    } else {
      const { itemCode } = def.fetch;
      const seeded = seed.at(-1);
      const start = seeded === undefined ? HISTORY_START : monthAfter(seeded[0]);
      const newest = stored === null ? null : lastMonth(stored.points);
      from = newest ?? start;
      answer = await sources.tokyo(itemCode, from, thisMonth);
      if (newest !== null && answer.some(([month, value]) => month > newest && value !== null)) {
        const again = monthsBefore(newest, READ_AGAIN - 1);
        from = again > start ? again : start;
        answer = await sources.tokyo(itemCode, from, thisMonth);
      }
    }
  } catch (error) {
    throw new Error(`${def.id}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
  for (const { month, reason } of def.known) {
    // A withdrawn month that the answer leaves out takes its place without a value.
    if (reason !== "withdrawn" || month < from || answer.some(([m]) => m === month)) continue;
    const next = answer.findIndex(([m]) => m > month);
    answer = answer.toSpliced(next === -1 ? answer.length : next, 0, [month, null]);
  }
  const answered = new Set(answer.map(([month]) => month));
  if (stored === null && !answered.has(from)) throw new Error(`${def.id}: ${from}: the answer lacks the first month it was asked for`);
  const points = [...(stored?.points ?? seed).filter(([month]) => month < from && !answered.has(month)), ...answer];
  while (points.at(-1)?.[1] === null) points.pop(); // a series ends with its newest figure
  return points;
}

function monthsBefore(month: Month, count: number): Month {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 - count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

const isKnown = (def: SeriesDef, month: Month, reason: "withdrawn" | "jump"): boolean =>
  def.known.some((one) => one.month === month && one.reason === reason);

function checkHistory(def: SeriesDef, points: Point[], stored: Stored | null, seed: Point[], thisMonth: Month): void {
  for (const [month, value] of stored?.points ?? []) {
    if (value !== null && valueAt(points, month) === null && !isKnown(def, month, "withdrawn")) throw new Error(`${def.id}: ${month}: lost: data/ holds a value and the new answer has none`);
  }
  for (const [month, value] of seed) {
    const found = valueAt(points, month);
    if (found !== value) throw new Error(`${def.id}: ${month}: ${found} where the seed has ${value}; a seeded month never changes`);
  }
  const newest = lastMonth(points);
  if (newest > thisMonth) throw new Error(`${def.id}: ${newest}: a figure for a month that has not come yet`);
  let latest = newest;
  for (let i = 0; i < BEHIND; i++) latest = monthAfter(latest);
  if (latest < thisMonth) throw new Error(`${def.id}: ${newest}: the newest figure is more than three months behind ${thisMonth}`);
  const revised = revisions(def, stored, points).filter(({ month, to }) => to !== null || !isKnown(def, month, "withdrawn")).length;
  if (revised > def.max_revised && !isRebased(def, stored)) throw new Error(`${def.id}: ${revised} stored months changed in one run; the limit is ${def.max_revised}`);
  for (const { month, says } of jumps(def, points)) {
    if (!isKnown(def, month, "jump")) throw new Error(`${def.id}: ${month}: ${says}`);
  }
}

/** The months that lie further than `max_step` from the last value before them: in per cent of it, or in points. */
function jumps(def: SeriesDef, points: Point[]): { month: Month; says: string }[] {
  const out: { month: Month; says: string }[] = [];
  let before: { month: Month; value: number } | null = null;
  for (const [month, value] of points) {
    if (value === null) continue;
    if (before !== null && def.step_in === "points") {
      const step = Math.abs(value - before.value);
      if (step > def.max_step) out.push({ month, says: `${value} is ${step.toFixed(3)} points from ${before.value} in ${before.month}; the limit is ${def.max_step} points` });
    } else if (before !== null) {
      const step = Math.abs(value / before.value - 1) * 100;
      if (step > def.max_step) out.push({ month, says: `${value} is ${step.toFixed(1)}% from ${before.value} in ${before.month}; the limit is ${def.max_step}%` });
    }
    before = { month, value };
  }
  return out;
}

/** The entries of `known` that excuse nothing any more: a person may take them off the list. */
function staleEntries(def: SeriesDef, points: Point[]): string[] {
  const jumped = jumps(def, points).map(({ month }) => month);
  return def.known
    .filter(({ month, reason }) => (reason === "jump" ? !jumped.includes(month) : valueAt(points, month) !== null))
    .map(({ month, reason }) => `${def.id}: known: ${month}, ${reason}: no longer applies`);
}

/** The stored months whose value differs in the new points. */
const revisions = (def: SeriesDef, stored: Stored | null, points: Point[]): Revision[] =>
  (stored?.points ?? []).map(([month, from]) => ({ series: def.id, month, from, to: valueAt(points, month) })).filter(({ from, to }) => from !== to);

/**
 * The list of corrections with this run's added at its end. A run that died after writing the list finds the same
 * change again, so an entry that already stands as the newest of its month, or of its series' base, is not made twice.
 */
function corrected(dataDir: string, firstRun: boolean, revised: Revision[], rebased: { series: string; from: string; to: string }[], noticed: string): CorrectionsFile {
  const name = "corrections.json";
  const file = (readJson(dataDir, name) ?? (firstRun ? { contract: CONTRACT_VERSION, corrections: [] } : null)) as CorrectionsFile | null;
  if (file === null) throw new Error(`${name}: is gone; the list only grows, so put it back as it was`);
  insist(name, validateCorrections(file));
  const all: Correction[] = [...file.corrections];
  const newest = (series: string, month?: Month) => all.findLast((one) => one.series === series && (one.kind === "figure" ? one.month : undefined) === month);
  const holds = (from: unknown, to: unknown, one: Correction | undefined) => one !== undefined && one.from === from && one.to === to;

  // A dropped entry shows where the last run's build.json still names it; for older ones the project's history has to do.
  const last = (readJson(dataDir, "build.json") as Partial<BuildFile> | null)?.revised ?? [];
  for (const { series, month, from, to } of last) {
    if (from !== null && !all.some((one) => one.kind === "figure" && one.series === series && one.month === month && holds(from, to, one))) throw new Error(`${name}: ${series}, ${month}: is not on the list, and build.json names it as revised`);
  }
  for (const { series, month, from, to } of revised) {
    if (from !== null && !holds(from, to, newest(series, month))) all.push({ kind: "figure", series, month, from, to, noticed });
  }
  for (const { series, from, to } of rebased) {
    if (!holds(from, to, newest(series))) all.push({ kind: "base", series, from, to, noticed });
  }
  return { contract: CONTRACT_VERSION, corrections: all };
}

const seriesFile = (def: SeriesDef, points: Point[], fetched_at: string): SeriesFile => ({
  contract: CONTRACT_VERSION,
  id: def.id,
  unit: def.unit,
  frequency: def.frequency,
  source: def.source,
  source_id: def.source_id,
  period: { first: def.first ?? HISTORY_START, last: points.at(-1)?.[0] ?? "" },
  fetched_at,
  pipeline: MODULE[def.fetch.via],
  points,
});

function registryRow(def: SeriesDef, file: SeriesFile, before: RegistryRow | undefined, time: string): RegistryRow {
  const { fetch: _fetch, known: _known, first: _first, ...hand } = def;
  const last_period = file.period.last;
  const first_seen = before?.last_period === last_period ? before.first_seen : time;
  return { ...hand, first_period: file.period.first, last_period, released: null, first_seen, fetched_at: file.fetched_at };
}

export async function run(dataDir: string, sources: Sources, now: Date): Promise<{ changed: string[]; revised: Revision[]; wrote: string[]; stale: string[]; warnings: string[] }> {
  const time = now.toISOString().replace(/\.\d{3}Z$/, "Z");
  const thisMonth = time.slice(0, 7);
  const files: SeriesFile[] = [];
  const changed: string[] = [];
  const revised: Revision[] = [];
  const rebased: { series: string; from: string; to: string }[] = [];
  const stale: string[] = [];
  for (const def of SERIES) insist(def.id, validateKnown(def));

  const before = (readJson(dataDir, "registry.json") as Partial<RegistryFile> | null)?.series ?? [];
  // BLS serves only so many requests a day. When it does not answer, its stored figures stay, and Japan's are taken all the same.
  let usAsked: Promise<Map<string, Point[]> | NoAnswer> | undefined;
  const us = () => (usAsked ??= sources.bls(SERIES.flatMap(({ fetch }) => (fetch.via === "bls" ? [fetch.seriesId] : [])), Number(HISTORY_START.slice(0, 4)), Number(thisMonth.slice(0, 4))).catch((error: unknown) => {
    if (error instanceof NoAnswer) return error;
    throw error;
  }));

  let indexAsked: Promise<Map<string, Point[]>> | undefined;
  const cpi = () => (indexAsked ??= sources.cpi());

  for (const def of SERIES) {
    const stored = readStored(dataDir, def);
    const seed = readSeed(dataDir, def);
    const points = await fetchHistory(def, stored, seed, sources, thisMonth, us, cpi);
    const same = stored !== null && JSON.stringify(stored.points) === JSON.stringify(points);
    const file = seriesFile(def, points, same ? stored.fetched_at : time);
    insist(def.id, validateSeries(file, def));
    checkHistory(def, points, stored, seed, thisMonth);
    files.push(file);
    stale.push(...staleEntries(def, points));
    if (same) continue;
    changed.push(def.id);
    if (stored !== null && isRebased(def, stored)) rebased.push({ series: def.id, from: stored.unit, to: def.unit });
    else revised.push(...revisions(def, stored, points));
  }

  const registry: RegistryFile = {
    contract: CONTRACT_VERSION,
    series: SERIES.map((def, i) => registryRow(def, files[i]!, before.find((row) => row.id === def.id), time)),
  };
  insist("registry.json", validateRegistry(registry));
  const things = THINGS.map((thing) => thingFile(thing, files, registry.series.find(({ id }) => id === thing.JP.series)?.events ?? []));
  for (const thing of things) insist(`things/${thing.id}.json`, validateThing(thing, registry));
  const index = cpiFile();
  insist("cpi.json", validateCpi(index, registry.series.map(({ id }) => id)));
  insist("spending.json", validateSpending(SPENDING));

  const corrections = corrected(dataDir, before.length === 0, revised, rebased, time.slice(0, 10));
  insist("corrections.json", validateCorrections(corrections));

  const lastBuild = readJson(dataDir, "build.json") as BuildFile | null;
  const refusal = await us();
  const no_answer: BuildFile["no_answer"] = [];
  const warnings: string[] = [];
  if (refusal instanceof NoAnswer) {
    const source = "U.S. Bureau of Labor Statistics";
    const since = lastBuild?.no_answer?.find((one) => one.source === source)?.since ?? time.slice(0, 10);
    no_answer.push({ source, since });
    const newest = SERIES.flatMap(({ fetch }, i) => (fetch.via === "bls" ? [files[i]!.period.last] : [])).sort().at(-1);
    warnings.push(`No answer from BLS since ${since}; the US prices stay as they were, up to ${newest}. ${refusal.message}`);
  }

  // Compared with data/ as text, so that a changed word of ours is written too. Only a changed
  // value makes a new build.json: its date is the page's "Data last changed". A missing one is written again, and an office
  // that begins or ceases to answer changes that one line in it.
  // The series come last: if a run dies while writing, the next one still finds the change and lists it.
  const outputs: [name: string, text: string][] = [
    ["corrections.json", toText(corrections)],
    ["registry.json", toText(registry)],
    ["cpi.json", toText(index)],
    ["spending.json", toText(SPENDING)],
    ...things.map((thing): [string, string] => [`things/${thing.id}.json`, toText(thing)]),
    ...files.map((file): [string, string] => [`series/${file.id}.json`, toText(file)]),
  ];
  const differing = outputs.filter(([name, text]) => readText(dataDir, name) !== text);
  if (changed.length > 0 || readText(dataDir, "build.json") === null) {
    const data_changed_at = files.map((file) => file.fetched_at).sort().at(-1) ?? time;
    const build: BuildFile = { contract: CONTRACT_VERSION, data_changed_at, changed, revised, checks: { schema: "pass", range: "pass", no_month_lost: "pass" }, no_answer };
    insist("build.json", validateBuild(build));
    differing.unshift(["build.json", toText(build)]);
  } else if (toText(lastBuild?.no_answer ?? null) !== toText(no_answer)) {
    const build = { ...lastBuild, no_answer };
    insist("build.json", validateBuild(build));
    differing.unshift(["build.json", toText(build)]);
  }
  for (const [name, text] of differing) {
    const bytes = Buffer.byteLength(text);
    const limit = name === "registry.json" ? REGISTRY_MAX_BYTES : MAX_BYTES;
    if (bytes > limit) throw new Error(`${name}: ${bytes} bytes, over the limit of ${limit.toLocaleString("en")} bytes`);
  }

  for (const [name, text] of differing) {
    mkdirSync(dirname(join(dataDir, name)), { recursive: true });
    writeFileSync(join(dataDir, name), text);
  }
  return { changed, revised, wrote: differing.map(([name]) => name), stale, warnings };
}

/** A warning in GitHub's form, which it shows on the page of the run. A raw line break would let the rest pass for another command. */
export const warningLine = (text: string): string =>
  `::warning title=US prices::${text.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A")}`;

/** Tells the workflow whether there is something to commit: one line, also in the file GitHub names. */
export function announce(wrote: string[], outputFile: string | undefined, print: (line: string) => void): void {
  const line = `changed=${wrote.length > 0}`;
  print(line);
  if (outputFile) appendFileSync(outputFile, `${line}\n`);
}

if (import.meta.main) {
  // Imported here, so that the tests of run() need neither source. An error anywhere ends the process with code 1.
  const { rememberAnswers } = await import("./http.ts");
  const { fetchBls } = await import("./sources/bls.ts");
  const { fetchBoj } = await import("./sources/boj.ts");
  const { fetchCpi } = await import("./sources/cpi.ts");
  const { fetchTokyoPrice } = await import("./sources/estat-rps.ts");
  const once = rememberAnswers(); // the foods stand in one workbook, and all of a month's on one listing page
  const sources: Sources = {
    bls: (seriesIds, fromYear, toYear) => fetchBls(seriesIds, fromYear, toYear),
    tokyo: (itemCode, from, to) => fetchTokyoPrice(itemCode, from, to, once),
    boj: (code, from) => fetchBoj(code, from),
    cpi: () => fetchCpi(CPI_SERIES),
  };
  const { wrote, stale, warnings } = await run(fileURLToPath(new URL("../data", import.meta.url)), sources, new Date());
  for (const line of [...stale, ...warnings.map(warningLine)]) console.log(line);
  announce(wrote, process.env.GITHUB_OUTPUT, console.log);
}
