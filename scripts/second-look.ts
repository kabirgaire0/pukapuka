// A second look at the figures, once a week (.github/workflows/weekly.yml): stored figures are fetched again by another
// route, and some sums are worked out again without the site's code. A difference stops the run. The route is never the
// pipeline's own:
//   Tokyo's prices   table 2 of the survey; the pipeline reads the city table. Same survey, so this finds a wrong
//                    reading, not a wrong source. The first months of 17 things were read from table 2 itself, so
//                    those months are not looked at (`from` below).
//   The price index  the Statistics Dashboard, for all items; the pipeline reads the index's own file. The Dashboard has
//                    no monthly figures for the ten groups: they are held against the index of all items, by their weights.
//   Yen per dollar   the bank's daily rates, averaged here; the pipeline reads the bank's average.
//   US figures       NONE. The provider's pages refuse programs, the St. Louis Fed's legal page rules out this use, and
//                    another copy was ruled out by the project. The output says so on every run; a person compares them.
//   Bank rates       NONE that we know of. The household survey is entered by a person, once a year.
// At most five requests go to one provider. Tokyo's things stand in four workbooks, so the seed chooses which to open.
// A provider that refuses is "not compared" and is not asked again. An answer that our own reader cannot read is a fault: the
// other figures are still compared, then the run stops. `node scripts/second-look.ts [seed]`: the seed
// decides which months are drawn; without one it is today's date, so each week looks at others.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type { CpiFile, Month, Point, SeriesFile, ThingFile } from "../pipeline/contract.ts";
import { USER_AGENT } from "../pipeline/http.ts";
import { entriesOf, listingUrl } from "../pipeline/sources/estat-rps.ts";
import { readWorkbook, type Sheet } from "../pipeline/xlsx.ts";
import { isMap, report } from "./report.ts";

/** The points of each series, by its id. */
export type Stored = Record<string, Point[]>;
export const readStored = (): Stored => Object.fromEntries(readdirSync("data/series").map((file) => {
  const { id, points } = JSON.parse(readFileSync(`data/series/${file}`, "utf8")) as SeriesFile;
  return [id, points];
}));

// --- which figures --------------------------------------------------------------------

/** The workbooks of table 2 that hold our things. */
type Book = "food" | "fresh" | "energy" | "petrol";
interface Tokyo { code: string; amount: string; book: Book; from: Month }
/** From the month on that the pipeline read from the city table; before it our figure came from table 2 itself. The run that
    brings December 2026 reads the twelve months before it from the city table too. */
const CITY_TABLE = "2019-01", SEEDED = "2026-11";
const TOKYO: Record<string, Tokyo> = Object.fromEntries((([
  ["eggs", "1341", "(1パック・10個)", "food", CITY_TABLE], ["milk", "1303", "(1本・1,000mL)", "food", CITY_TABLE], ["bread", "1021", "(1kg)", "food", CITY_TABLE], ["petrol", "7301", "(1L)", "petrol", CITY_TABLE],
  ["rice", "1002", "(1袋・5kg)", "food", SEEDED], ["spaghetti", "1042", "(1kg)", "food", SEEDED], ["flour", "1071", "(1袋・1kg)", "food", SEEDED], ["butter", "1321", "(1箱・200g)", "food", SEEDED],
  ["cheese", "1331", "(100g)", "food", SEEDED], ["sugar", "1632", "(1袋・1kg)", "food", SEEDED], ["chicken", "1221", "(100g)", "food", SEEDED], ["beef", "1203", "(100g)", "food", SEEDED],
  ["bacon", "1271", "(100g)", "food", SEEDED], ["coffee", "1922", "(100g)", "food", SEEDED], ["chips", "1783", "(100g)", "food", SEEDED], ["beer", "2021", "(1パック・350mL×6)", "food", SEEDED],
  ["bananas", "1581", "(1kg)", "fresh", SEEDED], ["potatoes", "1412", "(1kg)", "fresh", SEEDED], ["tomatoes", "1436", "(1kg)", "fresh", SEEDED],
  ["electricity", "3511", "(1か月)", "energy", SEEDED], ["gas", "3605", "(1か月)", "energy", SEEDED],
]) as [string, string, string, Book, Month][]).map(([name, code, amount, book, from]) => [`jp.rps.tokyo.${name}`, { code, amount, book, from }]));
const EGGS = "jp.rps.tokyo.eggs", OLDER_FOOD = [EGGS, "jp.rps.tokyo.milk", "jp.rps.tokyo.bread"];
const CPI = "jp.cpi.all", CPI_AT_DASHBOARD = "0703010601010090000"; // all items, 2025 = 100: a new base brings a new number
const RATE = "jp.boj.usdjpy", FIRST_XLSX_YEAR = 2021;
/** Series that have a second route; every other one is named in the output as not compared. */
const COMPARED = new Set([...Object.keys(TOKYO), CPI, RATE]);

type Route = "newest table 2" | "older table 2" | "dashboard" | "daily rates";
export interface Figure { id: string; month: Month; value: number; route: Route }

const newestOf = (points: Point[]): Month => { const last = points.findLast(([, value]) => value !== null); if (!last) throw new Error("a series holds no figure"); return last[0]; };
const back = (month: Month, by: number): Month => { const n = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 - by; return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`; };

/** The December issue that is looked at beside the newest one. */
const olderIssue = (newest: Month, pick: (what: string, from: number) => number): Month => `${FIRST_XLSX_YEAR + pick("issue", Number(newest.slice(0, 4)) - FIRST_XLSX_YEAR)}-12`;
const picker = (seed: string) => (what: string, from: number): number => createHash("sha256").update(`${seed} ${what}`).digest().readUInt32BE(0) % from;

/** What the seed opens beside the food workbook of the newest issue: two of the other three, or an older issue. */
const CHOICES: Book[][] = [["fresh", "energy"], ["fresh", "petrol"], ["energy", "petrol"], []];
const opened = (pick: (what: string, from: number) => number): Book[] => ["food", ...CHOICES[pick("workbooks", CHOICES.length)]!];
const looksBack = (books: Book[]): boolean => books.length === 1;

/** The newest figure of each thing in the opened workbooks, and more drawn by the seed. */
export function draw(stored: Stored, seed: string): Figure[] {
  const pick = picker(seed), figures: Figure[] = [], books = opened(pick);
  const add = (route: Route, id: string, from: Month, to: Month, times = 1, must = true) => {
    for (let i = 0; i < times; i++) {
      const open = stored[id]!.filter(([month, value]) => value !== null && month >= from && month <= to && !figures.some((one) => one.id === id && one.month === month));
      if (open.length === 0) { if (must) throw new Error(`${id}: no figure to draw from ${from} to ${to}`); return; }
      const [month, value] = open[pick(`${id} ${route} ${i}`, open.length)]!;
      figures.push({ id, month, value: value!, route });
    }
  };
  const newest = (id: string) => newestOf(stored[id]!), later = (a: Month, b: Month) => (a > b ? a : b);
  const issue = newest(EGGS), older = olderIssue(issue, pick), cityFrom = (from: Month) => (from === SEEDED && issue > SEEDED ? back(SEEDED, 11) : from);
  for (const [id, { book, from }] of Object.entries(TOKYO)) if (books.includes(book)) { add("newest table 2", id, issue, issue); add("newest table 2", id, later(cityFrom(from), back(issue, 12)), back(issue, 1), 1, from === CITY_TABLE); }
  if (looksBack(books)) for (const id of OLDER_FOOD) add("older table 2", id, back(older, 12), older, 2);
  add("dashboard", CPI, newest(CPI), newest(CPI)); add("dashboard", CPI, "2019-01", newest(CPI), 3);
  add("daily rates", RATE, newest(RATE), newest(RATE)); add("daily rates", RATE, "2019-01", newest(RATE), 3);
  return figures;
}

// --- asking ---------------------------------------------------------------------------

export interface Tools { fetch: typeof fetch; wait: (ms: number) => Promise<unknown>; readBook: (bytes: Uint8Array) => Sheet[] }
/** Why a figure is not compared through no fault of ours. Every other error is a fault of our reader, and stops the run. */
class NotThere extends Error {}
const TOOLS: Tools = {
  fetch, wait: (ms) => new Promise((done) => setTimeout(done, ms)),
  readBook: (bytes) => readWorkbook(bytes, { maxEntryBytes: 20_000_000, maxEntries: 50 }),
};
const PAUSE_MS = 1100, MOST_REQUESTS = 5, MAX_BYTES = 5_000_000, TIMEOUT_MS = 60_000;

/** The Statistics Dashboard and e-Stat are one provider under two names. */
const providerOf = (host: string): string => (host.endsWith(".e-stat.go.jp") ? "e-Stat" : host);
/** Asks each address once, waits a second between two, and after a refusal leaves that host alone. */
function asker({ fetch, wait }: Tools) {
  const asked = new Map<string, number>(), refused = new Map<string, string>();
  let first = true;
  return async (url: string): Promise<Uint8Array> => {
    const { host } = new URL(url), provider = providerOf(host), times = asked.get(provider) ?? 0;
    if (refused.has(host)) throw new NotThere(refused.get(host));
    if (times >= MOST_REQUESTS) throw new Error(`${provider} was asked ${times} times already`);
    asked.set(provider, times + 1);
    if (!first) await wait(PAUSE_MS);
    first = false;
    try {
      const response = await fetch(url, { headers: { "user-agent": USER_AGENT }, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
      const pieces: Uint8Array[] = []; let size = 0;
      for await (const piece of response.body ?? []) { size += piece.byteLength; if (size > MAX_BYTES) throw new Error("the answer is too long"); pieces.push(piece); }
      if (size === 0) throw new Error("the answer is empty");
      return Buffer.concat(pieces);
    } catch (error) {
      refused.set(host, `${host} gave no answer: ${error instanceof Error ? error.message : String(error)}`);
      throw new NotThere(refused.get(host), { cause: error });
    }
  };
}
type Ask = ReturnType<typeof asker>;
/** What was made, or the error it ended in, for whoever needs it: one bad answer does not take the others along. */
const kept = async <T>(make: () => Promise<T>): Promise<() => T> => { try { const made = await make(); return () => made; } catch (error) { return () => { throw error; }; } };
const json = async (ask: Ask, url: string): Promise<unknown> => JSON.parse(new TextDecoder().decode(await ask(url)));
const listIn = (value: unknown, ...path: string[]): unknown[] => { let at = value; for (const key of path) at = isMap(at) ? at[key] : undefined; if (!Array.isArray(at)) throw new Error(`the answer holds no ${path.join(".")}`); return at; };

// --- table 2 of the survey ------------------------------------------------------------

const TABLE_2 = "主要品目の東京都区部小売価格";
const plain = (value: unknown): string => String(value ?? "").normalize("NFKC").replaceAll("･", "・").replace(/\s+/g, "");

/** The number of the workbook that holds an item. The one for fresh food spans nearly all codes: for fresh food the widest range counts, for the rest the narrowest. */
export function findTable2(listing: string, code: string, book?: Book): string {
  const books = entriesOf(listing).filter(({ text }) => text.includes(TABLE_2)).flatMap(({ html, text }) => {
    const [, from, to] = /「(\d{4}) .*?」～「(\d{4}) /.exec(text) ?? [], id = /statInfId=(\d{12})&(?:amp;)?fileKind=0"/.exec(html)?.[1];
    return from && to && id && from <= code && code <= to ? [{ id, width: Number(to) - Number(from) }] : [];
  }).sort((a, b) => (a.width - b.width) * (book === "fresh" ? -1 : 1));
  if (!books[0]) throw new Error(`table 2 has no workbook for item ${code}`);
  return books[0].id;
}

/** Tokyo's price: items stand side by side, months one under the other. Fresh food also has rows for parts of a month, named
    under 旬別 (上旬, 中旬, 下旬: its first, second and last ten days); in the row of the whole month that cell is empty. The newest
    month of an issue has only parts, and a part is never taken for the month. */
export function readTable2(sheets: Sheet[], code: string, month: Month): number {
  const amount = plain(Object.values(TOKYO).find((item) => item.code === code)?.amount);
  const one = <T>(what: string, found: T[]): T => { if (found.length !== 1) throw new Error(`table 2, item ${code}: ${what} stands there ${found.length} times`); return found[0]!; };
  const rows = one("its title", sheets.map((sheet) => [...sheet.rows()].map(({ cells }) => cells)).filter((all) => all.some((cells) => [...cells.values()].some((value) => plain(value) === TABLE_2))));
  const headed = (label: string) => one(label, rows.filter((cells) => [...cells.values()].some((value) => plain(value) === label)));
  const columnOf = (cells: Map<string, string | number>, label: string) => one(label, [...cells].filter(([, value]) => plain(value) === label))[0];
  const column = columnOf(headed("銘柄符号"), code), money = headed("表章単位"), months = columnOf(money, plain("時間軸（月）"));
  const fresh = Object.values(TOKYO).some((item) => item.code === code && item.book === "fresh"), parts = fresh || [...money.values()].some((value) => plain(value) === "旬別") ? columnOf(money, "旬別") : undefined;
  if (plain(headed("単位").get(column)) !== amount || plain(money.get(column)) !== "円") throw new Error(`table 2, item ${code}: another amount or money than we know`);
  const ofMonth = rows.filter((cells) => plain(cells.get(months)) === `${month.slice(0, 4)}年${Number(month.slice(5))}月`), partOf = (cells: Map<string, string | number>) => (parts ? plain(cells.get(parts)) : "");
  const whole = ofMonth.filter((cells) => partOf(cells) === "");
  const isNewest = !rows.some((cells) => { const [, year, number] = /^(\d{4})年(\d{1,2})月$/.exec(plain(cells.get(months))) ?? []; return year && number ? `${year}-${number.padStart(2, "0")}` > month : false; });
  if (whole.length === 0 && ofMonth.length > 0 && isNewest) throw new NotThere(`table 2, item ${code}, ${month}: the month's own figure is not out, only ${ofMonth.map(partOf).join(", ")}`);
  const price = one(month, whole).get(column);
  if (typeof price !== "number") throw new Error(`table 2, item ${code}, ${month}: no price`);
  return price;
}

// --- comparing ------------------------------------------------------------------------

type Look = (figure: Figure) => number | undefined;
/** For each route, what it is called and how all its figures are read. */
function routes(ask: Ask, tools: Tools, issues: Record<"newest table 2" | "older table 2", Month>): Record<Route, { name: string; open: (figures: Figure[]) => Promise<Look> }> {
  const table2 = (issue: Month) => ({ name: `table 2 of ${issue}`, open: async (figures: Figure[]): Promise<Look> => {
    const listing = new TextDecoder().decode(await ask(listingUrl(issue))), books = new Map<string, () => Sheet[]>();
    const bookOf = ({ id }: Figure) => findTable2(listing, TOKYO[id]!.code, TOKYO[id]!.book);
    for (const figure of figures) {
      let book: string; try { book = bookOf(figure); } catch { continue; } // said when the figure is looked at
      if (!books.has(book)) books.set(book, await kept(async () => tools.readBook(await ask(`https://www.e-stat.go.jp/stat-search/file-download?statInfId=${book}&fileKind=0`))));
    }
    return (figure) => readTable2(books.get(bookOf(figure))!(), TOKYO[figure.id]!.code, figure.month);
  } });
  return {
    "newest table 2": table2(issues["newest table 2"]), "older table 2": table2(issues["older table 2"]),
    dashboard: { name: "the Statistics Dashboard", open: async () => {
      const rows = listIn(await json(ask, `https://dashboard.e-stat.go.jp/api/1.0/Json/getData?Lang=JP&IndicatorCode=${CPI_AT_DASHBOARD}&Cycle=1&RegionalRank=2&IsSeasonalAdjustment=1&TimeFrom=20190100&TimeTo=20991200`), "GET_STATS", "STATISTICAL_DATA", "DATA_INF", "DATA_OBJ");
      return ({ month }) => {
        const found = rows.flatMap((row) => { const value = isMap(row) ? row.VALUE : null; return isMap(value) && value["@indicator"] === CPI_AT_DASHBOARD && value["@time"] === `${month.replace("-", "")}00` && value["@regionCode"] === "00000" && value["@isSeasonal"] === "1" ? [value.$] : []; });
        if (found.length === 0) return undefined;
        if (found.length > 1 || typeof found[0] !== "string" || !/^\d+(\.\d+)?$/.test(found[0])) throw new Error(`the Dashboard's answer for ${month} is not one number`);
        return Number(found[0]);
      };
    } },
    "daily rates": { name: "the average of the bank's daily rates", open: async (figures) => {
      const means = new Map<Month, () => number | undefined>();
      for (const { month } of figures) means.set(month, await kept(async () => {
        const at = month.replace("-", ""), [series] = listIn(await json(ask, `https://www.stat-search.boj.or.jp/api/v1/getDataCode?format=json&lang=en&db=FM08&code=FXERD04&startDate=${at}&endDate=${at}`), "RESULTSET");
        if (!isMap(series) || series.SERIES_CODE !== "FXERD04") throw new Error(`the bank's answer for ${month} holds another series`);
        const days = listIn(series, "VALUES", "VALUES").filter((day) => typeof day === "number");
        return days.length > 0 ? days.reduce((sum, day) => sum + day, 0) / days.length : undefined;
      }));
      return ({ month }) => means.get(month)!();
    } },
  };
}

const isSame = (id: string, ours: number, theirs: number): boolean => Math.abs(ours - theirs) <= (id === RATE ? 0.00501 : 1e-9); // the bank gives its average to two decimals

/** Fewer figures than this, and the look was none: the run stops. */
export const FEWEST = 8;
/** What stops the run. A figure that could not be compared does not, unless our own reader failed or hardly any could. */
export const stops = ({ agree, differ, faults }: { agree: string[]; differ: string[]; faults: string[] }, { wrong }: { wrong: string[] }): string[] =>
  [...differ, ...faults, ...wrong, ...(agree.length + differ.length < FEWEST ? [`fewer than ${FEWEST} figures could be compared`] : [])];

export async function lookAgain(stored: Stored, seed: string, tools: Tools = TOOLS): Promise<{ agree: string[]; differ: string[]; not: string[]; faults: string[] }> {
  const agree: string[] = [], differ: string[] = [], not: string[] = [], faults: string[] = [], figures = draw(stored, seed), newest = newestOf(stored[EGGS]!), books = opened(picker(seed));
  const all = routes(asker(tools), tools, { "newest table 2": newest, "older table 2": olderIssue(newest, picker(seed)) });
  for (const [route, { name, open }] of Object.entries(all)) {
    const mine = figures.filter((figure) => figure.route === route); if (mine.length === 0) continue;
    const leftOut = ({ id, month }: Figure, error: unknown) => { const why = error instanceof Error ? error.message : String(error); if (error instanceof NotThere) not.push(`${id} ${month}: ${why}`); else faults.push(`${id} ${month}: our own reader failed: ${why}`); };
    const look = await kept(() => open(mine));
    for (const figure of mine) {
      const at = `${figure.id} ${figure.month}`;
      try {
        const theirs = look()(figure);
        if (theirs === undefined) not.push(`${at}: ${name} holds no figure`);
        else (isSame(figure.id, figure.value, theirs) ? agree : differ).push(`${at}: we have ${figure.value}, ${name} has ${Number(theirs.toFixed(4))}`);
      } catch (error) { leftOut(figure, error); }
    }
  }
  for (const [id, { book }] of Object.entries(TOKYO)) if (!books.includes(book)) not.push(`${id} ${newest}: left for another seed`);
  not.push(...Object.keys(stored).filter((id) => !COMPARED.has(id)).sort().map((id) => `${id} ${newestOf(stored[id]!)}: no second route`));
  return { agree, differ, not, faults };
}

// --- sums -----------------------------------------------------------------------------

export interface Shown { things: ThingFile[]; cpi: CpiFile }
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
export const readShown = (): Shown => ({ things: readdirSync("data/things").map((file) => read(`data/things/${file}`) as ThingFile), cpi: read("data/cpi.json") as CpiFile });

/** Prices for the amounts the pages show, from the published figures and the units' own definitions, beside the stored ones. */
export function sumsAgain(stored: Stored, { things, cpi }: Shown): { right: string[]; wrong: string[] } {
  const right: string[] = [], wrong: string[] = [];
  const say = (what: string, ours: number, shown: number | undefined, mayDiffer: number) => (shown !== undefined && Math.abs(ours - shown) <= mayDiffer ? right : wrong).push(`${what}: by hand ${Number(ours.toFixed(4))}, the site has ${shown === undefined ? "none" : Number(shown.toFixed(4))}`);
  const POUND = 453.59237, GALLON = (231 * 2.54 ** 3) / 1000; // grams; a gallon is 231 cubic inches of 2.54 cm, here in litres
  const sum = (id: string, country: "JP" | "US", series: string, what: string, by: number) => {
    const prices = things.find((one) => one.id === id)?.[country].prices ?? [], [month, value] = stored[series]?.findLast((point) => point[1] !== null) ?? ["", null];
    const ours = (value ?? NaN) * by; // the stored price is rounded to five digits
    say(`${what}, ${month}`, ours, prices.find(([m]) => m === month)?.[1] ?? undefined, Math.abs(ours) * 5.1e-5);
  };
  sum("eggs", "JP", "jp.rps.tokyo.eggs", "a dozen eggs in Tokyo, sold in tens, in yen", 12 / 10);
  sum("rice", "JP", "jp.rps.tokyo.rice", "a kilogram of rice in Tokyo, sold by five, in yen", 1 / 5);
  sum("electricity", "JP", "jp.rps.tokyo.electricity", "10 kWh in Tokyo, from a bill for 402, in yen", 10 / 402); // 441 kWh until 2024-12
  sum("milk", "US", "us.bls.ap.milk", "a litre of US milk, sold by the gallon, in dollars", 1 / GALLON);
  sum("bread", "US", "us.bls.ap.bread", "500 g of US bread, sold by the pound, in dollars", 500 / POUND);

  // The ten groups, weighted, make the index of all items: only from the year after the base, as older years are joined on.
  const month = newestOf(stored[cpi.all] ?? []), of = (id: string) => stored[id]?.find(([m]) => m === month)?.[1] ?? NaN, weights = cpi.groups.reduce((all, { weight }) => all + weight, 0);
  say(`Japan's price index from its ten groups, ${month}`, cpi.groups.reduce((all, { weight, series }) => all + weight * of(series), 0) / weights, of(cpi.all), GROUPS_MAY_DIFFER);
  return { right, wrong };
}
/** Points of the index: every group is rounded to one decimal, and so is the whole. */
const GROUPS_MAY_DIFFER = 0.1;

if (import.meta.main) {
  const seed = process.argv[2] ?? new Date().toISOString().slice(0, 10), stored = readStored();
  const look = await lookAgain(stored, seed), sums = sumsAgain(stored, readShown()), { agree, differ, not, faults } = look, { right, wrong } = sums;
  for (const line of [...agree, ...right]) console.log(`second-look: agrees: ${line}`);
  for (const line of not) console.log(`second-look: NOT COMPARED: ${line}`);
  console.log(`second-look: seed ${seed}: ${agree.length + differ.length} figures compared, US and bank rates: none; ${not.length} not compared; ${faults.length} not read, by our own fault; ${right.length + wrong.length} sums worked out again`);
  report("second-look", stops(look, sums), agree.length + right.length, "figures and sums");
}
