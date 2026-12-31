// The second look at the figures (tasks L3 and R4). No test here opens a connection: a made-up provider answers.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { CpiFile, Month, Point, ThingFile } from "../../pipeline/contract.ts";
import type { Sheet } from "../../pipeline/xlsx.ts";
import { draw, FEWEST, findTable2, lookAgain, readStored, readTable2, type Shown, stops, sumsAgain, type Stored, type Tools } from "../../scripts/second-look.ts";

const MONTHS: Month[] = Array.from({ length: 96 }, (_, i) => `${2019 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`); // to 2026-12
/** Tokyo's things: survey code, amount, and the last digit of the made-up workbook they stand in. */
const THINGS = [["eggs", 1341, "(1パック･10個)", 3], ["milk", 1303, "(1本･1,000mL)", 3], ["bread", 1021, "(1kg)", 3], ["petrol", 7301, "(1L)", 4], ["rice", 1002, "(1袋･5kg)", 3], ["spaghetti", 1042, "(1kg)", 3], ["flour", 1071, "(1袋･1kg)", 3],
  ["butter", 1321, "(1箱･200g)", 3], ["cheese", 1331, "(100g)", 3], ["sugar", 1632, "(1袋･1kg)", 3], ["chicken", 1221, "(100g)", 3], ["beef", 1203, "(100g)", 3], ["bacon", 1271, "(100g)", 3], ["coffee", 1922, "(100g)", 3], ["chips", 1783, "(100g)", 3],
  ["beer", 2021, "(1パック･350mL×6)", 3], ["bananas", 1581, "(1kg)", 2], ["potatoes", 1412, "(1kg)", 2], ["tomatoes", 1436, "(1kg)", 2], ["electricity", 3511, "(1か月)", 5], ["gas", 3605, "(1か月)", 5]] as [string, number, string, number][];
const JP = Object.fromEntries(THINGS.map(([name, code]) => [`jp.rps.tokyo.${name}`, String(code)])) as Record<string, string>;
const CITY = ["eggs", "milk", "bread", "petrol"].map((name) => `jp.rps.tokyo.${name}`), inBook = (digit: number) => THINGS.filter(([, , , book]) => book === digit).map(([name]) => `jp.rps.tokyo.${name}`);
const US = ["us.bls.ap.eggs", "us.bls.ap.milk", "us.bls.ap.bread"], NO_ROUTE = ["jp.boj.deposit", "jp.cpi.food", ...US].sort();
const IDS = [...Object.keys(JP), ...NO_ROUTE, "jp.boj.usdjpy", "jp.cpi.all"];
/** A value of its own for each series and month, so that a mix-up of either shows. */
const made = (id: string, month: Month): number => 100 + IDS.indexOf(id) * 200 + MONTHS.indexOf(month);
const stored = (change: (id: string, month: Month, value: number) => number = (_, __, value) => value, until: Month = "2026-11"): Stored =>
  Object.fromEntries(IDS.map((id) => [id, MONTHS.filter((month) => month <= until).map((month): Point => [month, change(id, month, made(id, month))])]));

/** A sheet as the workbook reader gives it: rows of cells by column. */
const sheet = (rows: Record<string, string | number>[]): Sheet => ({ name: "B002-2", cell: () => null, *rows() { for (const [i, cells] of rows.entries()) yield { row: i + 1, cells: new Map(Object.entries(cells)) }; } });
/** Fresh food has rows for parts of a month (旬別): beside the month's own row for the month before the newest, and alone for the newest. */
const FRESH = inBook(2);
function table2(until: Month, items: string[]): Sheet[] {
  const at = MONTHS.indexOf(until), ids = items.map((code) => Object.keys(JP).find((id) => JP[id] === code)!);
  const row = (label: string, of: (id: string, i: number) => string | number) => ({ L: label, ...Object.fromEntries(ids.map((id, i) => [`A${i}`, of(id, i)])) });
  const said = (month: Month) => `${month.slice(0, 4)}年${Number(month.slice(5))}月`, prices = (month: Month, more = 0) => Object.fromEntries(ids.map((id, i) => [`A${i}`, made(id, month) + more]));
  const fresh = ids.some((id) => FRESH.includes(id)), part = (month: Month, name: string, more: number) => ({ J: said(month), K: name, ...prices(month, more) });
  return [sheet([
    { H: "表題：", I: "主要品目の東京都区部小売価格" }, row("銘柄符号", (id) => Number(JP[id])),
    row("単位", (id) => THINGS.find(([, code]) => String(code) === JP[id])![2]), { J: "時間軸（月）", ...(fresh ? { K: "旬別" } : {}), ...row("表章単位", () => "円") },
    ...MONTHS.slice(at - 12, fresh ? at : at + 1).map((month) => ({ J: said(month), ...prices(month) })),
    ...(fresh ? [part(MONTHS[at - 1]!, "上旬", 5), part(MONTHS[at - 1]!, "中旬", 0), part(MONTHS[at - 1]!, "下旬", 7), part(MONTHS[at]!, "上旬", 5), part(MONTHS[at]!, "中旬", 0)] : []),
  ])];
}
const entry = (words: string, id: number) => `<article class="stat-dataset_list-item">${words}<a href="/stat-search/file-download?statInfId=${String(id).padStart(12, "0")}&amp;fileKind=0">EXCEL</a></article>`;
const listing = (year = 0) => `<html>${entry("表番号 1 主要品目の都市別小売価格 「1001 米」～「9951 学」", year * 10 + 1)}${entry("表番号 2 主要品目の東京都区部小売価格【x】 「1101 まぐろ」～「9183 切り花」", year * 10 + 2)}${entry("表番号 2 主要品目の東京都区部小売価格【x】 「1001 米（単一，「コシ」）」～「2183 給食」", year * 10 + 3)}${entry("表番号 2 主要品目の東京都区部小売価格【x】 「5011 着物」～「7413 通信料」", year * 10 + 4)}${entry("表番号 2 主要品目の東京都区部小売価格【x】 「3001 民営家賃」～「4515 清掃代」", year * 10 + 5)}</html>`;
const LISTING = listing();

/** Answers as the providers do. What was asked, and when, is kept. */
function provider(answer: (url: URL) => Response | undefined = () => undefined) {
  const asked: URL[] = [], waits: number[] = [];
  let issue: Month = "2026-11";
  const get = async (address: string | URL | Request): Promise<Response> => {
    const url = new URL(String(address)); asked.push(url);
    const own = answer(url); if (own) return own;
    const p = url.searchParams;
    if (url.pathname === "/stat-search/files") { issue = `${p.get("year")!.slice(0, 4)}-${p.get("month")!.slice(-2)}`; return new Response(listing(Number(issue.slice(0, 4)))); }
    if (url.pathname === "/stat-search/file-download") return new Response(`${issue} ${Number(p.get("statInfId")) % 10}`);
    if (url.host === "dashboard.e-stat.go.jp") return Response.json({ GET_STATS: { RESULT: { status: "0" }, STATISTICAL_DATA: { DATA_INF: { DATA_OBJ: MONTHS.map((m) => ({ VALUE: { "@indicator": "0703010601010090000", "@time": `${m.replace("-", "")}00`, "@regionCode": "00000", "@isSeasonal": "1", $: String(made("jp.cpi.all", m)) } })) } } } });
    const month = `${p.get("startDate")!.slice(0, 4)}-${p.get("startDate")!.slice(4)}`, value = made("jp.boj.usdjpy", month);
    return Response.json({ STATUS: 200, RESULTSET: [{ SERIES_CODE: "FXERD04", VALUES: { SURVEY_DATES: [1, 2, 3], VALUES: [value - 1, null, value + 1] } }] });
  };
  const tools: Tools = { fetch: get as typeof fetch, wait: async (ms) => { waits.push(ms); }, readBook: (bytes) => { const [until, file] = new TextDecoder().decode(bytes).split(" "); return table2(until as Month, inBook(Number(file)).map((id) => JP[id]!)); } };
  return { tools, asked, waits };
}

/** One seed for each choice of workbooks: what it leaves out tells which. */
const SEEDS = Array.from({ length: 40 }, (_, i) => String(i)), ofSeed = (seed: string) => draw(stored(), seed);
const isBack = (seed: string) => ofSeed(seed).some(({ route }) => route === "older table 2"), opens = (seed: string, name: string) => ofSeed(seed).some(({ id }) => id === `jp.rps.tokyo.${name}`);
const OLDER = SEEDS.find(isBack)!, FRESH_ENERGY = SEEDS.find((seed) => opens(seed, "tomatoes") && opens(seed, "gas"))!, FRESH_PETROL = SEEDS.find((seed) => opens(seed, "tomatoes") && opens(seed, "petrol"))!, ENERGY_PETROL = SEEDS.find((seed) => opens(seed, "gas") && opens(seed, "petrol"))!;
const KINDS = [[OLDER, 32, 0], [FRESH_ENERGY, 28, 3], [FRESH_PETROL, 28, 3], [ENERGY_PETROL, 30, 0]] as const; // 15 foods and 3 of their older months, 8 of the index and the rate, the rest from the other workbooks; then the fresh foods, whose newest month is not out
test("every figure drawn agrees, and what was not looked at is said, the US figures every time", async () => {
  for (const [seed, count, early] of KINDS) {
    const { agree, differ, not, faults } = await lookAgain(stored(), seed, provider().tools), looked = new Set(ofSeed(seed).map(({ id }) => id));
    assert.deepEqual([differ, faults], [[], []]); assert.equal(agree.length, count, `${seed}: ${not.join("\n")}`); assert.equal(ofSeed(seed).length, count + early);
    assert.deepEqual(not.map((line) => line.split(" ").slice(0, 2)), [...(early ? FRESH : []), ...Object.keys(JP).filter((id) => !looked.has(id)), ...NO_ROUTE].map((id) => [id, "2026-11:"]));
    assert.deepEqual(not.filter((line) => line.endsWith("no second route")).map((line) => line.split(" ")[0]), NO_ROUTE);
  }
});
test("the same seed draws the same figures, another seed others, none twice, and every workbook has its turn", () => {
  const names = (seed: string) => ofSeed(seed).map(({ id, month }) => `${id} ${month}`), turns = { back: 0, fresh: 0, energy: 0, petrol: 0 };
  assert.deepEqual(names("x"), names("x")); assert.notDeepEqual(names("x"), names("y"));
  for (let i = 0; i < 200; i++) { const seed = String(i), drawn = names(seed); assert.equal(new Set(drawn).size, drawn.length, seed); turns.back += Number(isBack(seed)); turns.fresh += Number(opens(seed, "tomatoes")); turns.energy += Number(opens(seed, "gas")); turns.petrol += Number(opens(seed, "petrol")); }
  assert.ok(turns.back > 25 && turns.back < 80, JSON.stringify(turns)); for (const times of [turns.fresh, turns.energy, turns.petrol]) assert.ok(times > 70 && times < 130, JSON.stringify(turns));
  for (const [seed] of KINDS) for (const id of [...inBook(3), "jp.boj.usdjpy", "jp.cpi.all"]) assert.ok(names(seed).includes(`${id} 2026-11`), `${id}: the newest month is looked at`);
});
test("a month that was read from table 2 itself is not held against table 2", () => {
  for (const seed of SEEDS) for (const { id, month } of ofSeed(seed)) if (id in JP && !CITY.includes(id)) assert.equal(month, "2026-11", id);
});
test("a month without a figure is not drawn", () => {
  const gaps = stored(); for (const id of IDS) gaps[id] = gaps[id]!.map(([month, value], i): Point => [month, i % 2 === 0 || i > 92 ? value : null]);
  for (const id of Object.keys(JP)) gaps[id]![94] = ["2026-11", made(id, "2026-11")];
  for (let i = 0; i < 50; i++) for (const { id, month, value } of draw(gaps, String(i))) assert.equal(value, made(id, month));
});
test("one wrong figure in any series is found, and said with both values", async () => {
  for (const [seed] of KINDS) for (const id of new Set(ofSeed(seed).map((figure) => figure.id).filter((id) => !FRESH.includes(id)))) {
    const { tools } = provider(), wrong = stored((of, _, value) => (of === id ? value * 1.01 : value)), { differ } = await lookAgain(wrong, seed, tools);
    assert.ok(differ.length > 0, id); for (const line of differ) assert.match(line, new RegExp(`^${id} \\d{4}-\\d\\d: we have [\\d.]+, .+ has [\\d.]+$`));
  }
});
test("a hair's breadth is a difference, but for the rounding of the exchange rate", async () => {
  const by = async (id: string, more: number) => (await lookAgain(stored((of, _, value) => (of === id ? value + more : value)), OLDER, provider().tools)).differ.length > 0;
  for (const id of ["jp.rps.tokyo.eggs", "jp.rps.tokyo.beer", "jp.cpi.all"]) assert.equal(await by(id, 0.004), true, id);
  assert.equal(await by("jp.boj.usdjpy", 0.004), false); assert.equal(await by("jp.boj.usdjpy", 0.006), true);
});
test("no provider is asked more than five times, and a second passes before each further request", async () => {
  for (const [seed] of KINDS) {
    const { tools, asked, waits } = provider(); await lookAgain(stored(), seed, tools);
    for (const provider of ["e-stat.go.jp", "boj.or.jp"]) { const times = asked.filter((url) => url.host.endsWith(provider)).length; assert.ok(times > 0 && times <= 5, `${provider}: ${times}`); }
    assert.ok(asked.every(({ host }) => ["www.e-stat.go.jp", "dashboard.e-stat.go.jp", "www.stat-search.boj.or.jp"].includes(host)), "no other host");
    assert.equal(waits.length, asked.length - 1); assert.ok(waits.every((ms) => ms >= 1000));
    assert.equal(new Set(asked.map(String)).size, asked.length);
  }
});
test("the client name says what the program is, and a redirect is not followed", async () => {
  const { tools } = provider(), seen: RequestInit[] = [];
  await lookAgain(stored(), "x", { ...tools, fetch: ((url: string, init: RequestInit) => { seen.push(init); return tools.fetch(url, init); }) as typeof fetch });
  for (const init of seen) { assert.deepEqual(init.headers, { "user-agent": "official-price-pipeline/0.1" }); assert.equal(init.redirect, "error"); assert.ok(init.signal); }
});
test("a provider that refuses is not compared and not asked again", async () => {
  for (const [host, lost] of [["www.e-stat.go.jp", 24], ["dashboard.e-stat.go.jp", 4], ["www.stat-search.boj.or.jp", 4]] as const) {
    for (const refusal of [() => new Response("no", { status: 403 }), () => new Response("", { status: 200 }), () => { throw new TypeError("fetch failed"); }]) {
      const { tools, asked } = provider((url) => (url.host === host ? refusal() : undefined)), { agree, differ, not, faults } = await lookAgain(stored(), OLDER, tools);
      assert.deepEqual([agree.length, differ.length, not.length, faults], [32 - lost, 0, 6 + NO_ROUTE.length + lost, []], host);
      assert.equal(asked.filter((url) => url.host === host).length, 1, host);
      const other = provider((url) => (url.host === host ? refusal() : undefined)); await lookAgain(stored(), ENERGY_PETROL, other.tools);
      assert.equal(other.asked.filter((url) => url.host === host).length, 1, `${host}, with other workbooks`);
    }
  }
  assert.ok(FEWEST > 0 && FEWEST <= 8);
});
test("an answer of another shape is a fault of our reader, and never passes for agreement", async () => {
  for (const host of ["www.e-stat.go.jp", "dashboard.e-stat.go.jp", "www.stat-search.boj.or.jp"]) for (const body of ["<html></html>", "{}", "[]", "null", '{"series":{"docs":[{}]}}']) {
    const { agree, differ, not, faults } = await lookAgain(stored(), OLDER, provider((url) => (url.host === host ? new Response(body) : undefined)).tools);
    assert.equal(differ.length, 0, `${host} ${body}`); assert.ok(agree.length < 32 && agree.length + faults.length === 32, `${host} ${body}`);
    assert.equal(not.length, 6 + NO_ROUTE.length, `${host} ${body}`);
  }
  const other = provider((url) => (url.host.endsWith("boj.or.jp") ? Response.json({ RESULTSET: [{ SERIES_CODE: "FXERD99", VALUES: { VALUES: [1] } }] }) : undefined));
  assert.equal((await lookAgain(stored(), OLDER, other.tools)).faults.length, 4, "another series than the one asked for");
  const twice = provider((url) => (url.host.startsWith("dashboard") ? Response.json({ GET_STATS: { STATISTICAL_DATA: { DATA_INF: { DATA_OBJ: [...MONTHS, ...MONTHS].map((m) => ({ VALUE: { "@indicator": "0703010601010090000", "@time": `${m.replace("-", "")}00`, "@regionCode": "00000", "@isSeasonal": "1", $: "1" } })) } } } }) : undefined));
  assert.equal((await lookAgain(stored(), OLDER, twice.tools)).faults.length, 4, "a month that stands there twice");
});
test("one workbook that our reader cannot read is a fault, and everything else is still compared", async () => {
  const made = provider(), { tools } = made, readBook: Tools["readBook"] = (bytes) => { if (new TextDecoder().decode(bytes).endsWith(" 2")) throw new Error("the workbook is broken"); return tools.readBook(bytes); };
  const look = await lookAgain(stored(), FRESH_ENERGY, { ...tools, readBook });
  assert.deepEqual([look.agree.length, look.differ.length, look.faults.length], [28, 0, 3]);
  for (const [i, line] of look.faults.entries()) assert.equal(line, `${FRESH[i]} 2026-11: our own reader failed: the workbook is broken`);
  assert.ok(!look.not.some((line) => FRESH.some((id) => line.startsWith(id))), "said once, as a fault");
  assert.deepEqual(stops(look, { wrong: [] }), look.faults);
});
test("one workbook that is refused is not compared, no fault, and what was read before it still is", async () => {
  let files = 0;
  const { tools } = provider((url) => (url.pathname === "/stat-search/file-download" && ++files === 2 ? new Response("no", { status: 403 }) : undefined));
  const look = await lookAgain(stored(), ENERGY_PETROL, tools);
  assert.deepEqual([look.differ, look.faults, stops(look, { wrong: [] })], [[], [], []]); assert.ok(look.agree.length > 8 && look.agree.length < 30); assert.ok(look.not.some((line) => line.includes("HTTP 403")));
});
test("fresh food: the row of the whole month counts, never a part of it, and a month without such a row is not compared", async () => {
  const rows = () => [...table2("2026-12", ["1581", "1412", "1436"])[0]!.rows()].map(({ cells }) => Object.fromEntries(cells)), of = (id: string, month: Month) => readTable2([sheet(rows())], JP[id]!, month);
  for (const id of FRESH) {
    assert.equal(of(id, "2026-11"), made(id, "2026-11")); assert.equal(of(id, "2026-10"), made(id, "2026-10"));
    assert.throws(() => of(id, "2026-12"), /2026-12: the month's own figure is not out, only 上旬, 中旬/);
  }
  const turned = rows(); turned.splice(5, turned.length - 5, ...turned.slice(5).reverse()); assert.equal(readTable2([sheet(turned)], "1581", "2026-11"), made(FRESH[0]!, "2026-11"), "wherever the row stands");
  const nameless = rows(); for (const row of nameless) if (row.K === "旬別") delete row.K; assert.throws(() => readTable2([sheet(nameless)], "1581", "2026-10"), /旬別/, "without the column nobody can tell a part from the month");
  const gone = rows().filter((row) => row.J !== "2026年11月" || "K" in row); assert.throws(() => readTable2([sheet(gone)], "1581", "2026-11"), /2026-11 stands there 0 times/, "only the newest month may lack its own row");
  const again = rows(); again.push(again.find((row) => row.J === "2026年11月" && !("K" in row))!); assert.throws(() => readTable2([sheet(again)], "1581", "2026-11"), /2 times/);
});
test("fresh food: once the next issue is out, a wrong figure is found", async () => {
  const december = (wrong = "") => stored((id, _, value) => (id === wrong ? value + 1 : value), "2026-12"), seed = SEEDS.find((one) => draw(december(), one).some(({ id }) => id === FRESH[0]))!;
  const look = await lookAgain(december(), seed, provider().tools); assert.deepEqual([look.differ, look.faults], [[], []]);
  for (const id of FRESH) { assert.equal(look.agree.filter((line) => line.startsWith(id)).length, 1, id); assert.equal((await lookAgain(december(id), seed, provider().tools)).differ.length, 1, id); }
});

test("a month that the other route does not hold is not compared", async () => {
  const empty = [["www.stat-search.boj.or.jp", { RESULTSET: [{ SERIES_CODE: "FXERD04", VALUES: { VALUES: [null] } }] }, 4],
    ["dashboard.e-stat.go.jp", { GET_STATS: { STATISTICAL_DATA: { DATA_INF: { DATA_OBJ: [] } } } }, 4]] as const;
  for (const [host, body, lost] of empty) {
    const { agree, differ, not, faults } = await lookAgain(stored(), OLDER, provider((url) => (url.host === host ? Response.json(body) : undefined)).tools);
    assert.deepEqual([agree.length, differ.length, not.filter((line) => line.includes("holds no figure")).length, faults], [32 - lost, 0, lost, []], host);
  }
});
test("a difference and a fault of our reader stop the run, a figure that was not compared does not, and too few do", () => {
  const some = (n: number) => Array.from({ length: n }, (_, i) => `line ${i}`), fine = { wrong: [] };
  assert.deepEqual(stops({ agree: some(20), differ: [], faults: [] }, fine), []); assert.deepEqual(stops({ agree: some(FEWEST), differ: [], faults: [] }, fine), []);
  assert.deepEqual(stops({ agree: some(19), differ: ["d"], faults: ["f"] }, { wrong: ["w"] }), ["d", "f", "w"]);
  assert.match(stops({ agree: some(FEWEST - 1), differ: [], faults: [] }, fine).join(), /fewer than/);
  assert.deepEqual(stops({ agree: some(20), differ: [], faults: ["f"] }, fine), ["f"]);
});
test("table 2: the narrowest workbook that holds the item, the widest for fresh food, never the city table", () => {
  assert.equal(findTable2(LISTING, "1341"), "000000000003"); assert.equal(findTable2(LISTING, "7301"), "000000000004"); assert.equal(findTable2(LISTING, "1412"), "000000000003"); assert.equal(findTable2(LISTING, "1412", "fresh"), "000000000002");
  assert.throws(() => findTable2("<html></html>", "1341"), /table 2/); assert.throws(() => findTable2(LISTING.replaceAll("7413", "7200").replaceAll("9183", "7200"), "7301"), /table 2/);
});
test("table 2: a price is found by its item, month and unit, and anything unexpected is an error", () => {
  const rows = () => [...table2("2026-11", ["1341", "1303"])[0]!.rows()].map(({ cells }) => Object.fromEntries(cells));
  assert.equal(readTable2([sheet(rows())], "1303", "2026-03"), made("jp.rps.tokyo.milk", "2026-03"));
  const broken: [string, (all: Record<string, string | number>[]) => void][] = [
    ["another title", (all) => { all[0]!.I = "主要品目の都市別小売価格"; }], ["the item twice", (all) => { all[1]!.A1 = 1341; }], ["another amount", (all) => { all[2]!.A0 = "(1パック･6個)"; }],
    ["another money", (all) => { all[3]!.A0 = "ドル"; }], ["the month twice", (all) => { all[6]!.J = all[5]!.J!; }], ["a mark for a price", (all) => { all[5]!.A0 = "-"; }], ["no month column", (all) => { delete all[3]!.J; }],
  ];
  for (const [what, spoil] of broken) { const all = rows(); spoil(all); assert.throws(() => readTable2([sheet(all)], "1341", "2025-12"), Error, what); }
  assert.equal(readTable2([sheet(rows())], "1341", "2025-12"), made("jp.rps.tokyo.eggs", "2025-12")); assert.throws(() => readTable2([sheet(rows())], "1341", "2024-01")); assert.throws(() => readTable2([sheet(rows())], "1021", "2026-03"));
});

/** The published figures and what the pages show, as the pipeline would make them. */
const FACTORS = { eggs: ["JP", "jp.rps.tokyo.eggs", 1.2], rice: ["JP", "jp.rps.tokyo.rice", 0.2], electricity: ["JP", "jp.rps.tokyo.electricity", 10 / 402], milk: ["US", "us.bls.ap.milk", 1 / 3.785411784], bread: ["US", "us.bls.ap.bread", 500 / 453.59237] } as const;
function shown(from: Stored): Shown {
  const things = Object.entries(FACTORS).map(([id, [country, series, factor]]) => ({ id, JP: { prices: [] }, US: { prices: [] }, [country]: { series, prices: from[series]!.map(([month, value]): Point => [month, value === null ? null : Number((value * factor).toPrecision(5))]) } }) as unknown as ThingFile);
  return { things, cpi: { all: "jp.cpi.all", groups: [{ id: "food", weight: 3000, series: "jp.cpi.food" }, { id: "other", weight: 7000, series: "jp.cpi.other" }] } as unknown as CpiFile };
}
const forSums = (): Stored => ({ ...stored(), "jp.cpi.all": [["2026-10", 100], ["2026-11", 113]], "jp.cpi.food": [["2026-10", 90], ["2026-11", 120.1]], "jp.cpi.other": [["2026-10", 90], ["2026-11", 110]] });
test("the sums, worked out by hand, equal what the pages show", () => { const all = forSums(), { right, wrong } = sumsAgain(all, shown(all)); assert.deepEqual(wrong, []); assert.equal(right.length, 6); });
test("a wrong figure, a wrong factor or a missing thing is found by the sum that uses it", () => {
  const all = forSums();
  for (const [id, words] of [["eggs", "dozen eggs"], ["rice", "rice"], ["electricity", "10 kWh"], ["milk", "US milk"], ["bread", "US bread"]] as const) {
    const pages = shown(all), thing = pages.things.find((one) => one.id === id)!, side = thing[FACTORS[id][0]]; side.prices = side.prices.map(([month, value]): Point => [month, value! * 1.0002]);
    assert.match(sumsAgain(all, pages).wrong.join("\n"), new RegExp(words), id); assert.equal(sumsAgain(all, pages).wrong.length, 1);
    const none = shown(all); none.things = none.things.filter((one) => one.id !== id); assert.match(sumsAgain(all, none).wrong.join("\n"), /the site has none/, id);
    const older = shown(all), late = older.things.find((one) => one.id === id)![FACTORS[id][0]]; late.prices = late.prices.slice(0, -1); assert.equal(sumsAgain(all, older).wrong.length, 1, `${id}: a page that is a month behind`);
  }
  for (const [id, by] of [["jp.cpi.all", 0.2], ["jp.cpi.food", 1], ["jp.cpi.other", -1]] as const) assert.match(sumsAgain({ ...all, [id]: all[id]!.map(([month, value]): Point => [month, value! + by]) }, shown(all)).wrong.join(), /ten groups/, id);
  assert.match(sumsAgain({ ...all, "jp.cpi.food": [["2026-10", 90]] }, shown(all)).wrong.join(), /ten groups/, "a group that is a month behind");
});

test("once December is in, table 2 is a second route for the last twelve months of every Tokyo thing", () => {
  const stored = readStored(), at = (from: Stored) => new Set(["1", "2", "3", "4", "5", "6", "7", "8", "9"].flatMap((seed) => draw(from, seed)).filter(({ id, route, month }) => id === "jp.rps.tokyo.rice" && route === "newest table 2" && month !== "2026-11" && month !== "2026-12").map(({ month }) => month));
  const november = Object.fromEntries(Object.entries(stored).map(([id, points]) => [id, points.filter(([month]) => month <= "2026-11")])) as Stored; assert.equal(at(november).size, 0); // read from table 2 itself
  const december = Object.fromEntries(Object.entries(november).map(([id, points]) => [id, [...points, ["2026-12", points.at(-1)![1]]]])) as Stored, months = [...at(december)]; assert.ok(months.length > 1); assert.ok(months.every((month) => month >= "2025-12"));
});
