// Japan's prices from e-Stat (plan, task T3b). No test here opens a connection.
// fixtures/estat/README.md and fixtures/xlsx/README.md say where the files come from.
import type { TestContext } from "node:test";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SeedFile } from "../../pipeline/contract.ts";
import { lastMonth, monthAfter } from "../../pipeline/derive.ts";
import { FIRST_MONTH, fetchTokyoPrice, findCityWorkbook, listingUrl, parseCityTable } from "../../pipeline/sources/estat-rps.ts";
import type { Sheet } from "../../pipeline/xlsx.ts";
import { readWorkbook } from "../../pipeline/xlsx.ts";

const fixture = (name: string) => readFileSync(new URL(`../../fixtures/${name}`, import.meta.url));
const workbook = (name: string) => readWorkbook(fixture(`xlsx/${name}`), { maxEntryBytes: 20_000_000, maxEntries: 50 });
const listing = (name: string) => fixture(`estat/${name}`).toString("utf8");

const sheets = workbook("city-2026-11.xlsx");
const petrol = workbook("city-2026-11-part3.xlsx");
/** The first month in this format. Its second sheet lists towns, and has a column of item codes too. */
const first = workbook("city-2020-12.xlsx");

// ---- Workbooks with one thing changed

type Value = string | number;
type Rows = { row: number; cells: Map<string, Value> }[];

function sheetOf(name: string, rows: Rows): Sheet {
  return {
    name,
    cell(ref) {
      const [, column = "", row] = /^([A-Z]+)(\d+)$/.exec(ref) ?? [];
      return rows.find((r) => r.row === Number(row))?.cells.get(column) ?? null;
    },
    rows: () => rows,
  };
}

/** The table with its rows changed by `edit`. */
function changed(edit: (rows: Rows) => Rows): Sheet[] {
  return sheets.map((s) => sheetOf(s.name, edit([...s.rows()].map(({ row, cells }) => ({ row, cells: new Map(cells) })))));
}

/** One cell set to another value, or taken out. */
const withCell = (ref: string, value: Value | null) => changed((rows) => {
  const [, column = "", row] = /^([A-Z]+)(\d+)$/.exec(ref) ?? [];
  const cells = rows.find((r) => r.row === Number(row))!.cells;
  if (value === null) cells.delete(column);
  else cells.set(column, value);
  return rows;
});

const ROW_OF = { "1021": 14, "1303": 64, "1341": 70 } as const;
/** Tokyo's price of an item. */
const withTokyoCell = (_: Sheet[], item: keyof typeof ROW_OF, value: Value | null) => withCell(`AM${ROW_OF[item]}`, value);
/** The price of bread in Sapporo, a row above the other items. */
const withPriceCell = (_: Sheet[], value: number) => withCell("P14", value);

const letters = (n: number): string => (n < 0 ? "" : letters(Math.floor(n / 26) - 1) + String.fromCharCode(65 + (n % 26)));
const index = (column: string) => [...column].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

// ---- The table

test("eggs in November 2026 cost 324 yen", () => assert.equal(parseCityTable(sheets, "1341", "2026-11"), 324));

test("the other three items", () => {
  assert.equal(parseCityTable(sheets, "1303", "2026-11"), 260);
  assert.equal(parseCityTable(sheets, "1021", "2026-11"), 574);
  assert.equal(parseCityTable(petrol, "7301", "2026-11"), 172);
});

test("a file of another month is an error", () => assert.throws(() => parseCityTable(sheets, "1341", "2026-10"), /2026-10.*month/));

test("an item that is not in the file is an error", () => assert.throws(() => parseCityTable(sheets, "9999", "2026-11"), /9999/));

test("a price that equals an item code is not a row", () => {
  assert.equal(parseCityTable(withPriceCell(sheets, 1341), "1303", "2026-11"), 260);
  assert.equal(parseCityTable(withPriceCell(sheets, 1303), "1303", "2026-11"), 260);
});

test("a mark nobody knows stops the run", () => {
  for (const mark of ["Y", "…", "－", "324", 324.5])
    assert.throws(() => parseCityTable(withTokyoCell(sheets, "1341", mark), "1341", "2026-11"), /2026-11.*mark/, String(mark));
});

test("an empty price stops the run", () => assert.throws(() => parseCityTable(withTokyoCell(sheets, "1341", null), "1341", "2026-11"), /2026-11.*mark/));

test("no survey that month is null", () => {
  assert.equal(parseCityTable(withTokyoCell(sheets, "1341", "-"), "1341", "2026-11"), null);
  assert.equal(parseCityTable(withTokyoCell(sheets, "1341", "..."), "1341", "2026-11"), null);
});

test("rows that move, as they did four times, are found", () => {
  const moved = changed((rows) => rows.map(({ row, cells }) => ({ row: row + 5, cells })));
  assert.equal(parseCityTable(moved, "1341", "2026-11"), 324);
});

test("a city more or less does not move Tokyo", () => {
  const moved = changed((rows) => rows.map(({ row, cells }) => ({ row, cells: new Map([...cells].map(([c, v]) => [letters(index(c) + 1), v])) })));
  assert.equal(moved[0]!.cell("AN70"), 324);
  assert.equal(parseCityTable(moved, "1341", "2026-11"), 324);
});

test("the first month after the seed, whose workbook has a second sheet", () => {
  assert.deepEqual(first.map((s) => s.name), ["B001-1", "市町村銘柄一覧"]);
  assert.deepEqual(["1341", "1303", "1021"].map((code) => parseCityTable(first, code, "2020-12")), [222, 216, 436]);
});

test("the list of towns is left alone, before or after the table", () => {
  const towns = first[1]!;
  assert.equal(parseCityTable([...sheets, towns], "1341", "2026-11"), 324);
  assert.equal(parseCityTable([towns, ...sheets], "1341", "2026-11"), 324);
});

test("a workbook without the table, or with two, is an error", () => {
  assert.throws(() => parseCityTable([], "1341", "2026-11"), /2026-11.*0 sheets/);
  assert.throws(() => parseCityTable([...sheets, ...sheets], "1341", "2026-11"), /2026-11.*2 sheets/);
});

test("the table is chosen by the title in the sheet, and must have its headings", () => {
  assert.throws(() => parseCityTable(withCell("I6", "主要品目の東京都区部小売価格"), "1341", "2026-11"), /2026-11.*0 sheets/);
  assert.throws(() => parseCityTable(withCell("H6", null), "1341", "2026-11"), /2026-11.*0 sheets/);
  assert.throws(() => parseCityTable(withCell("I11", "時"), "1341", "2026-11"), /2026-11.*時間軸/);
  assert.throws(() => parseCityTable(withCell("J11", "符号"), "1341", "2026-11"), /2026-11.*銘柄符号/);
});

test("Tokyo's region code and its name must stand in one column", () => {
  assert.throws(() => parseCityTable(withCell("AM11", "横浜市"), "1341", "2026-11"), /2026-11.*東京都区部/);
  assert.throws(() => parseCityTable(withCell("AM10", "14100"), "1341", "2026-11"), /2026-11.*13100/);
});

test("a price that is not in yen is an error", () => assert.throws(() => parseCityTable(withCell("N70", "千円"), "1341", "2026-11"), /2026-11.*千円/));

test("an item code that now stands for something else stops the run", () => {
  assert.throws(() => parseCityTable(withCell("K70", "うずらの卵"), "1341", "2026-11"), /2026-11.*1341.*うずらの卵/);
  assert.throws(() => parseCityTable(withCell("K70", "鶏卵加工品"), "1341", "2026-11"), /2026-11.*1341.*鶏卵加工品/);
  assert.throws(() => parseCityTable(withCell("L70", "1パック･6個"), "1341", "2026-11"), /2026-11.*1341.*6個/);
  assert.throws(() => parseCityTable(sheets, "1001", "2026-11"), /2026-11.*1001/);
});

test("a revision of the item that we do not know stops the run; one that we know does not", () => {
  assert.throws(() => parseCityTable(withCell("M70", "2026.10"), "1341", "2026-11"), /2026-11.*1341.*2026\.10/);
  assert.equal(sheets[0]!.cell("M64"), "2026.1");
  assert.equal(parseCityTable(sheets, "1303", "2026-11"), 260);
});

test("the marks of 2025 are known: each stands for a year, so the run meets it when it reads the last twelve months again", () => {
  // The row of eggs, made into another item's.
  const as = (code: string, name: string, amount: string, mark: string) => changed((rows) => rows.map((r) => r.row !== ROW_OF["1341"] ? r : {
    ...r, cells: new Map([...r.cells].map(([c, v]): [string, Value] => [c, v === 1341 || v === "1341" ? code : c === "K" ? name : c === "L" ? amount : v]).concat([["M", mark]])),
  }).filter((r) => r.row === ROW_OF["1341"] || ![...r.cells.values()].some((v) => String(v) === code)));
  for (const [code, name, amount, mark] of [["1042", "スパゲッティ", "1kg", "2025.10"], ["1783", "ポテトチップス", "100g", "2025.8"], ["3511", "電気代", "1か月・402kWh", "2025.1"]] as const) {
    assert.equal(parseCityTable(as(code, name, amount, mark), code, "2026-11"), parseCityTable(sheets, "1341", "2026-11"), code);
    assert.throws(() => parseCityTable(as(code, name, amount, "2025.11"), code, "2026-11"), /2025\.11/);
  }
});

test("an item that stands there twice is an error", () => {
  const twice = changed((rows) => [...rows, { row: 300, cells: new Map(rows.find((r) => r.row === ROW_OF["1341"])!.cells) }]);
  assert.throws(() => parseCityTable(twice, "1341", "2026-11"), /2026-11.*2 rows.*1341/);
});

// ---- The listing page

test("the address of a month's page", () => {
  assert.equal(listingUrl("2026-11"), "https://www.e-stat.go.jp/stat-search/files?page=1&layout=datalist&cycle=1&toukei=00200571&tstat=000000680001&tclass1val=0&year=20260&month=24101211&result_back=1");
  const codes = Array.from({ length: 12 }, (_, i) => new URL(listingUrl(`2021-${String(i + 1).padStart(2, "0")}`)).searchParams.get("month"));
  assert.deepEqual(codes, ["11010301", "11010302", "11010303", "12040604", "12040605", "12040606", "23070907", "23070908", "23070909", "24101210", "24101211", "24101212"]);
});

test("the listing names the workbook that holds eggs", () => {
  assert.match(findCityWorkbook(listing("2026-11.html"), "1341")!.statInfId, /^\d{12}$/);
  assert.deepEqual(findCityWorkbook(listing("2026-11.html"), "1341"), { statInfId: "000040545258", listed: "2026-12-18" });
});

test("petrol is in another workbook than eggs", () => assert.equal(findCityWorkbook(listing("2026-11.html"), "7301")!.statInfId, "000040545260"));

test("a month not yet published has no workbook", () => {
  assert.equal(findCityWorkbook(listing("not-yet.html"), "1341"), null);
  assert.equal(findCityWorkbook(listing("nothing-yet.html"), "1341"), null);
});

test("a page that is no listing is an error, not a month without data", () => {
  for (const page of ["<html><title>メンテナンス中</title><body>主要品目の都市別小売価格</body></html>", listing("nothing-yet.html").replace("ありませんでした", "")])
    assert.throws(() => findCityWorkbook(page, "1341"), /not a listing/);
});

test("a page that was cut short is an error", () => {
  for (const name of ["2026-11.html", "not-yet.html", "nothing-yet.html"]) {
    const page = listing(name).trimEnd();
    for (const length of [0, Math.floor(page.length / 2), page.length - 1])
      assert.throws(() => findCityWorkbook(page.slice(0, length), "1341"), /cut short/, `${name}, ${length} characters`);
  }
});

test("a published month in which no workbook holds the item is an error", () => assert.throws(() => findCityWorkbook(listing("2026-11.html"), "9999"), /0 workbooks.*9999/));

test("an entry that changed its form is an error", () => {
  const page = listing("2026-11.html");
  for (const [from, to] of [["statInfId=000040545258&fileKind=0", "id=000040545258"], ["2026-12-18", "18 Dec 2026"], ["「1001 ", "「A001 "], ["市町村銘柄設定一覧", "新しい一覧"]] as const) {
    assert.ok(page.includes(from), from);
    assert.throws(() => findCityWorkbook(page.replaceAll(from, to), "1341"), /not as expected/, from);
  }
});

// ---- The whole way

type Request = { url: string; at: number };

/** A stand-in for fetch: `answer` gives the body, or the status, for an address. */
const site = (answer: (url: URL) => string | Uint8Array<ArrayBuffer> | number, seen: Request[] = []): typeof fetch =>
  (async (address) => {
    const url = new URL(String(address));
    seen.push({ url: url.href, at: Date.now() });
    const body = answer(url);
    return typeof body === "number" ? new Response("", { status: body }) : new Response(body);
  }) as typeof fetch;

const isListing = (url: URL) => url.pathname === "/stat-search/files";
const eggsFile = Uint8Array.from(fixture("xlsx/city-2026-11.xlsx"));
/** e-Stat as it was on 2026-12-30: 2026-11 is out, 2026-12 is not. */
const estat = (url: URL) => (isListing(url) ? listing(url.searchParams.get("month") === "24101211" ? "2026-11.html" : "not-yet.html") : eggsFile);

/** Runs a task whose pauses take no time: the clock moves on by itself while the task waits. */
async function quickly<T>(t: TestContext, task: () => Promise<T>): Promise<T> {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let waiting = true;
  const result = task().finally(() => (waiting = false));
  result.catch(() => {}); // it is awaited below; until then a refusal is no surprise
  while (waiting) {
    await new Promise((next) => setImmediate(next));
    t.mock.timers.tick(100);
  }
  return result;
}

test("months before 2020-12 come from the seed", () => assert.rejects(fetchTokyoPrice("1341", "2020-11", "2020-12"), /before 2020-12/));

test("the source starts where the seed ends", () => {
  const seed: SeedFile = JSON.parse(readFileSync(new URL("../../data/seed/jp.rps.tokyo.eggs.json", import.meta.url), "utf8"));
  assert.equal(monthAfter(lastMonth(seed.points)), FIRST_MONTH);
});

test("a page instead of a workbook is an error", (t) =>
  assert.rejects(quickly(t, () => fetchTokyoPrice("1341", "2026-11", "2026-11", site((url) => (isListing(url) ? listing("2026-11.html") : "<!DOCTYPE html><title>メンテナンス中</title>")))), /2026-11.*not a workbook/));

test("a published month gives a point, a month not yet published gives none", async (t) => {
  const seen: Request[] = [];
  assert.deepEqual(await quickly(t, () => fetchTokyoPrice("1341", "2026-11", "2026-12", site(estat, seen))), [["2026-11", 324]]);
  assert.deepEqual(seen.map((r) => r.url), [
    listingUrl("2026-11"),
    "https://www.e-stat.go.jp/stat-search/file-download?statInfId=000040545258&fileKind=0",
    listingUrl("2026-12"),
  ]);
});

test("the first run asks for every month once, in order, one request a second at most", async (t) => {
  const seen: Request[] = [];
  assert.deepEqual(await quickly(t, () => fetchTokyoPrice("1341", FIRST_MONTH, "2026-12", site(() => listing("nothing-yet.html"), seen))), []);
  const months = ["2020-12"];
  while (months.length < 73) months.push(monthAfter(months.at(-1)!));
  assert.equal(months.at(-1), "2026-12");
  assert.deepEqual(seen.map((r) => r.url), months.map(listingUrl));
  for (const [i, { at }] of seen.entries()) if (i > 0) assert.ok(at - seen[i - 1]!.at >= 1000, `request ${i}: ${at - seen[i - 1]!.at} ms after the one before`);
});

test("a month that fails names itself", async (t) => {
  await assert.rejects(quickly(t, () => fetchTokyoPrice("1341", "2026-11", "2026-12", site((url) => (url.href === listingUrl("2026-12") ? 503 : estat(url))))), /^Error: 2026-12: HTTP 503/);
});

test("a workbook of another month is an error that names the month asked for", async (t) => {
  const wrong = (url: URL) => (isListing(url) ? listing("2026-11.html") : eggsFile);
  await assert.rejects(quickly(t, () => fetchTokyoPrice("1341", "2026-10", "2026-10", site(wrong))), /^Error: 2026-10: the row's month/);
});

test("a kept answer comes without a request and without a pause; a real request still waits its second", async (t) => {
  const seen: Request[] = [], times: number[] = [];
  const fetchImpl = site(estat, seen);
  await quickly(t, async () => {
    for (const to of ["2026-11", "2026-11", "2026-12"]) {
      const start = Date.now();
      assert.deepEqual(await fetchTokyoPrice("1341", "2026-11", to, fetchImpl), [["2026-11", 324]]);
      times.push(Date.now() - start);
    }
  });
  assert.equal(seen.length, 3); // the listing and the workbook of November, then the listing of December
  assert.ok(times[0]! >= 2000 && times[1]! < 1000 && times[2]! >= 1000, times.join());
  for (const [i, { at }] of seen.entries()) if (i > 0) assert.ok(at - seen[i - 1]!.at >= 1000);
});

test("an answer that failed is not kept: it is asked for again, after a pause", async (t) => {
  const seen: Request[] = [];
  let broken = true;
  const fetchImpl = site((url) => (broken ? 503 : estat(url)), seen);
  await quickly(t, async () => {
    await assert.rejects(fetchTokyoPrice("1341", "2026-11", "2026-11", fetchImpl), /HTTP 503/);
    broken = false;
    assert.deepEqual(await fetchTokyoPrice("1341", "2026-11", "2026-11", fetchImpl), [["2026-11", 324]]);
  });
  assert.equal(seen.length, 3);
  assert.ok(seen[1]!.at - seen[0]!.at >= 1000);
});
