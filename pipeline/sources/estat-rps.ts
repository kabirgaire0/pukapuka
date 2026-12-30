// Japan's prices: the city table of the Retail Price Survey, one workbook a month, from e-Stat.
// No account is needed. A month takes two requests: the page that lists its files, then the file.
//
// Task T3b of coordination/plans/2026-12-30-spikes-and-first-slice.md.

import type { Month, Point } from "../contract.ts";
import { monthAfter } from "../derive.ts";
import { fetchBytes, rememberAnswers } from "../http.ts";
import type { Sheet } from "../xlsx.ts";
import { quote, readWorkbook } from "../xlsx.ts";

/** The first month that e-Stat offers as .xlsx. The months before it are in data/seed/. */
export const FIRST_MONTH: Month = "2020-12";

const SITE = "https://www.e-stat.go.jp/stat-search";
const PAUSE_MS = 1000;
const PAGE_MAX_BYTES = 1_000_000; // a listing page is about 190 KB
const FILE_MAX_BYTES = 5_000_000; // a workbook is about 140 KB
const WORKBOOK_LIMITS = { maxEntryBytes: 20_000_000, maxEntries: 50 };

/** The price of an item in Tokyo for each month from `from` to `to`. A month not yet published is left out. */
export async function fetchTokyoPrice(itemCode: string, from: Month, to: Month, fetchImpl: typeof fetch = fetch): Promise<Point[]> {
  if (from < FIRST_MONTH) throw new Error(`${from}: before ${FIRST_MONTH}: use the seed`);
  const reader = readerOver(fetchImpl);
  const points: Point[] = [];
  for (let month = from; month <= to; month = monthAfter(month)) {
    const sheets = await fetchCityTable(itemCode, month, reader);
    if (sheets !== null) points.push([month, parseCityTable(sheets, itemCode, month)]);
  }
  return points;
}

async function fetchCityTable(itemCode: string, month: Month, reader: typeof fetch): Promise<Sheet[] | null> {
  try {
    const page = await fetchBytes(listingUrl(month), { maxBytes: PAGE_MAX_BYTES }, reader);
    const workbook = findCityWorkbook(new TextDecoder("utf-8", { fatal: true }).decode(page), itemCode);
    if (workbook === null) return null;
    const file = await fetchBytes(`${SITE}/file-download?statInfId=${workbook.statInfId}&fileKind=0`, { maxBytes: FILE_MAX_BYTES }, reader);
    return readWorkbook(file, WORKBOOK_LIMITS);
  } catch (error) {
    throw new Error(`${month}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

/** A fetch that waits before every request, so that e-Stat never gets more than one a second. */
const politely = (fetchImpl: typeof fetch): typeof fetch => async (input, init) => {
  await new Promise((done) => setTimeout(done, PAUSE_MS));
  return fetchImpl(input, init);
};

/**
 * Several items stand in one workbook, and all on one listing page. So each address is asked for once in a run;
 * the pause is inside the memory, and an answer already kept comes at once.
 */
const readers = new WeakMap<typeof fetch, typeof fetch>();
function readerOver(fetchImpl: typeof fetch): typeof fetch {
  const reader = readers.get(fetchImpl) ?? rememberAnswers(politely(fetchImpl));
  readers.set(fetchImpl, reader);
  return reader;
}

// ---- The listing page of a month

/** e-Stat's own codes for January to December. */
const MONTH_CODES = [
  "11010301", "11010302", "11010303", "12040604", "12040605", "12040606",
  "23070907", "23070908", "23070909", "24101210", "24101211", "24101212",
];
const CITY_TABLE = "主要品目の都市別小売価格";
/** Listed under the city table since 2023-06, but it says which towns report which items and holds no price. */
const LIST_OF_TOWNS = "市町村銘柄設定一覧";
const NOTHING_FOUND = "該当する統計データはありませんでした";

export function listingUrl(month: Month): string {
  const code = MONTH_CODES[Number(month.slice(5)) - 1];
  return `${SITE}/files?page=1&layout=datalist&cycle=1&toukei=00200571&tstat=000000680001&tclass1val=0&year=${month.slice(0, 4)}0&month=${code}&result_back=1`;
}

/** The files a listing page of e-Stat shows: each entry's source, and its text on one line. */
export function entriesOf(listingHtml: string): { html: string; text: string }[] {
  if (!listingHtml.trimEnd().endsWith("</html>")) throw new Error("the page is cut short");
  return listingHtml.split('<article class="stat-dataset_list-item">').slice(1).map((rest) => {
    const html = rest.split("</article>", 1)[0] ?? "";
    return { html, text: html.replace(/<[^<>]*>|&nbsp;/g, " ").replace(/\s+/g, " ") };
  });
}

/** The workbook of the city table that holds an item, and the date the page shows for it; null when the table is not out yet. */
export function findCityWorkbook(listingHtml: string, itemCode: string): { statInfId: string; listed: string } | null {
  const entries = entriesOf(listingHtml);
  const cityTable = entries.filter(({ text }) => text.includes(CITY_TABLE));
  if (cityTable.length === 0) {
    // Other tables of the survey come out weeks earlier. Before them, the page says that it found nothing.
    // A page that shows neither is not the page we know, and must not pass for a month without data.
    if (entries.some(({ text }) => text.includes("【")) || listingHtml.includes(NOTHING_FOUND)) return null;
    throw new Error("the page is not a listing of the survey's files");
  }

  const workbooks = cityTable.filter(({ text }) => !text.includes(`】 ${LIST_OF_TOWNS} `)).map(({ html, text }) => {
    // The title gives the first and the last item, 「1001 …」～「2183 …」, and an item's name may hold brackets of its own.
    const items = /】 「(\d{4}) .*?」～「(\d{4}) /.exec(text);
    const id = /\/file-download\?statInfId=(\d{12})&(?:amp;)?fileKind=0"/.exec(html);
    const listed = /公開（更新）日 (\d{4}-\d\d-\d\d) /.exec(text);
    if (!items?.[1] || !items[2] || !id?.[1] || !listed?.[1]) throw new Error(`an entry of the listing is not as expected: ${quote(text.trim())}`);
    return { first: items[1], last: items[2], statInfId: id[1], listed: listed[1] };
  });
  const [workbook, ...others] = workbooks.filter(({ first, last }) => first <= itemCode && itemCode <= last);
  if (workbook === undefined || others.length > 0) throw new Error(`${workbook ? others.length + 1 : 0} workbooks of the city table hold item ${itemCode}, one was expected`);
  return { statInfId: workbook.statInfId, listed: workbook.listed };
}

// ---- The city table

/**
 * What each item code stands for, as the survey prints it: the name, the amount, and the revisions of the item
 * since 2019, for as long as a run may read them (a mark stands until the same month of the next year). The survey may give a code to another product. A name, an amount or a revision that is not here
 * stops the run, until a person has looked at it, added the event to the registry, and then added it here.
 */
const ITEMS = new Map([
  ["1021", { name: "食パン", amount: "1kg", revisions: [""] }],
  ["1303", { name: "牛乳", amount: "1本･1,000mL", revisions: ["", "2026.1"] }],
  ["1341", { name: "鶏卵", amount: "1パック･10個", revisions: [""] }],
  ["1002", { name: "うるち米(単一原料米,「コシヒカリ」以外)", amount: "1袋・5kg", revisions: [""] }],
  ["1042", { name: "スパゲッティ", amount: "1kg", revisions: ["", "2025.10"] }],
  ["1071", { name: "小麦粉", amount: "1袋・1kg", revisions: [""] }],
  ["1203", { name: "牛肉(輸入品)", amount: "100g", revisions: [""] }],
  ["1221", { name: "鶏肉", amount: "100g", revisions: [""] }],
  ["1271", { name: "ベーコン", amount: "100g", revisions: [""] }],
  ["1321", { name: "バター", amount: "1箱・200g", revisions: [""] }],
  ["1331", { name: "チーズ(国産品)", amount: "100g", revisions: [""] }],
  ["1412", { name: "じゃがいも", amount: "1kg", revisions: [""] }],
  ["1436", { name: "トマト", amount: "1kg", revisions: [""] }],
  ["1581", { name: "バナナ", amount: "1kg", revisions: ["", "2026.7"] }],
  ["1632", { name: "砂糖", amount: "1袋・1kg", revisions: [""] }],
  ["1783", { name: "ポテトチップス", amount: "100g", revisions: ["", "2025.8"] }],
  ["1922", { name: "コーヒー豆", amount: "100g", revisions: ["", "2026.5"] }],
  ["2021", { name: "ビール", amount: "1パック・350mL×6", revisions: [""] }],
  ["3511", { name: "電気代", amount: "1か月・402kWh", revisions: ["", "2025.1"] }],
  ["3605", { name: "都市ガス代", amount: "1か月・1465.12MJ", revisions: [""] }],
  ["7301", { name: "ガソリン", amount: "1L", revisions: [""] }],
]);

type Cells = Map<string, string | number>;

/** Tokyo's price in whole yen; null when the survey has none for the month. Everything is found by its label. */
export function parseCityTable(sheets: Sheet[], itemCode: string, month: Month): number | null {
  const fail: (what: string) => never = (what) => {
    throw new Error(`${month}: ${what}`);
  };

  // The table is the sheet that carries its title. Until 2023-05 a workbook also holds a list of towns.
  const tables = sheets.map((sheet) => [...sheet.rows()]).filter((rows) =>
    rows.some(({ cells }) => columnsOf("表題:", cells).length > 0 && [...cells.values()].some((value) => plain(value).startsWith(CITY_TABLE))));
  const [rows] = tables;
  if (rows === undefined || tables.length > 1) fail(`${tables.length} sheets are titled ${CITY_TABLE}, one was expected`);
  // Rows have moved from year to year, so the headings are looked for as well.
  const headings = rows.find(({ cells }) => columnsOf("銘柄符号", cells).length > 0);
  if (headings === undefined) fail("no row is headed 銘柄符号");

  const column = (label: string, cells: Cells | undefined): string => {
    const columns = cells ? columnsOf(label, cells) : [];
    return columns.length === 1 && columns[0] ? columns[0] : fail(`${label} heads ${columns.length} columns, one was expected`);
  };
  const itemCodes = column("銘柄符号", headings.cells);
  const months = column("時間軸(月)", headings.cells);
  const names = column("品目", headings.cells);
  const amounts = column("単位", headings.cells);
  const revisions = column("銘柄改正年月", headings.cells);
  const currency = column("表章単位", headings.cells);
  const tokyo = column("東京都区部", headings.cells);
  // The row of region codes names Tokyo a second time.
  const regions = rows.find(({ cells }) => columnsOf("地域コード", cells).length > 0);
  if (column("13100", regions?.cells) !== tokyo) fail("region 13100 and 東京都区部 are not one column");

  const items = rows.filter(({ row, cells }) => row > headings.row && plain(cells.get(itemCodes)) === itemCode);
  const [item] = items;
  if (item === undefined || items.length > 1) fail(`${items.length} rows for item ${itemCode}, one was expected`);

  const [, year, number] = /^(\d{4})年(\d{1,2})月$/.exec(plain(item.cells.get(months))) ?? [];
  if (`${year}-${number?.padStart(2, "0")}` !== month) fail(`the row's month is ${quote(String(item.cells.get(months)))}`);
  const known = ITEMS.get(itemCode);
  const [name, amount, revision] = [names, amounts, revisions].map((c) => plain(item.cells.get(c)));
  // Until 2021-12 a description stood behind a name, in brackets. Where brackets are part of our own name, they must be there: beef has two rows, 国産品 and 輸入品.
  if (![name, name?.split("(", 1)[0]].includes(plain(known?.name)) || amount !== plain(known?.amount) || !known?.revisions.includes(revision ?? ""))
    fail(`item ${itemCode} is not as we know it: ${quote(`${name}, ${amount}, revised ${revision || "-"}`)}`);
  if (plain(item.cells.get(currency)) !== "円") fail(`the price is in ${quote(String(item.cells.get(currency)))}, not in 円`);

  const price = item.cells.get(tokyo);
  if (price === "-" || price === "...") return null; // the survey's own marks for "no price"
  if (typeof price !== "number" || !Number.isInteger(price)) fail(`item ${itemCode}: ${quote(String(price))} is neither a whole number of yen nor a mark we know`);
  return price;
}

/** The columns of a row whose cell says exactly this. */
function columnsOf(label: string, cells: Cells): string[] {
  return [...cells].filter(([, value]) => plain(value) === label).map(([column]) => column);
}

/** A cell as it is compared: full-width forms made plain, no spaces. */
function plain(value: string | number | undefined): string {
  return String(value ?? "").normalize("NFKC").replace(/\s+/g, "");
}
