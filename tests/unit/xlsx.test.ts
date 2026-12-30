// The reader for .xlsx (plan, task T3a). fixtures/xlsx/make.py makes every file read here;
// fixtures/xlsx/README.md says what each one is for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readWorkbook } from "../../pipeline/xlsx.ts";

const LIMITS = { maxEntryBytes: 20_000_000, maxEntries: 50 };
const bytes = (name: string) => readFileSync(new URL(`../../fixtures/xlsx/${name}`, import.meta.url));
const read = (name: string) => readWorkbook(bytes(name), LIMITS);

// ---- What the reader gives back

test("a number and a text, by reference", () => {
  const [s] = read("small.xlsx");
  assert.equal(s.cell("B2"), 324);
  assert.equal(s.cell("A2"), "鶏卵");
});

test("a cell that is not there is null", () => assert.equal(read("small.xlsx")[0].cell("C2"), null));

test("the reading is not glued to the name", () => assert.equal(read("small.xlsx")[0].cell("A3"), "牛乳"));

test("sheets come in the workbook's order", () => assert.deepEqual(read("small.xlsx").map((s) => s.name), ["data", "notes"]));

test("rows give their cells by column", () => {
  const row = [...read("small.xlsx")[0].rows()].find((r) => r.row === 2)!;
  assert.deepEqual([...row.cells], [["A", "鶏卵"], ["B", 324]]);
});

test("a cell after a gap keeps its own column", () => {
  const [s] = read("small.xlsx");
  assert.equal(s.cell("B3"), null);
  assert.equal(s.cell("C3"), 260);
  assert.equal(s.cell("AB7"), 7);
});

test("a row after a gap keeps its own number", () =>
  assert.deepEqual([...read("small.xlsx")[0].rows()].map((r) => r.row), [1, 2, 3, 4, 5, 7]));

test("each sheet has its own cells", () => {
  const [data, notes] = read("small.xlsx");
  assert.equal(data.cell("A1"), "品目");
  assert.equal(notes.cell("A1"), "second sheet");
  assert.equal(notes.cell("A2"), null);
});

test("numbers: a sign, decimals, ten digits", () => {
  const [s] = read("small.xlsx");
  assert.equal(s.cell("B4"), 574.5);
  assert.equal(s.cell("C4"), -2);
  assert.equal(s.cell("D7"), 2026001111);
});

test("texts: two runs, references, spaces that count, a mark, nothing", () => {
  const [s] = read("small.xlsx");
  assert.equal(s.cell("A4"), "食パン");
  assert.equal(s.cell("A7"), "A&B <1> \"q\" 'a' あい🥚");
  assert.equal(s.cell("B7"), " 1袋･5kg ");
  assert.equal(s.cell("D4"), "...");
  assert.equal(s.cell("C7"), "");
});

test("a sheet's name is decoded like any other text", () => assert.equal(read("sheet-name.xlsx")[0].name, "a&b 表"));

test("a hidden sheet is left out", () => {
  for (const name of ["hidden-sheet.xlsx", "very-hidden-sheet.xlsx"]) assert.deepEqual(read(name).map((s) => s.name), ["notes"], name);
});

test("a reference that is none is an error, not an empty cell", () => {
  const [s] = read("small.xlsx");
  for (const ref of ["b2", "B", "2", "", "B02", "$B$2", "B2 ", "B2:C3"])
    assert.throws(() => s.cell(ref), /not a cell reference/, JSON.stringify(ref));
});

test("entries that are stored, and entries whose sizes follow the data", () => {
  assert.equal(read("stored.xlsx")[0].cell("B2"), 324);
  assert.equal(read("descriptor.xlsx")[0].cell("B2"), 324);
});

test("bytes that sit inside a larger buffer", () => {
  const good = bytes("small.xlsx");
  const larger = new Uint8Array(good.length + 10);
  larger.set(good, 7);
  assert.equal(readWorkbook(larger.subarray(7, 7 + good.length), LIMITS)[0].cell("B2"), 324);
});

test("a relationship that points outside the file is ignored", () => assert.equal(read("external-rel.xlsx")[0].cell("B2"), 324));

// ---- The real city table of 2026-11, cut down to its heading rows and four items

test("the real table, part 1: the headings, and Tokyo's price of eggs, milk and bread", () => {
  const sheets = read("city-2026-11.xlsx");
  assert.deepEqual(sheets.map((s) => s.name), ["B001-1"]);
  const [s] = sheets;
  assert.deepEqual(["O10", "AM10", "J11", "K11", "P11", "AM11"].map((ref) => s.cell(ref)),
    ["地域コード", "13100", "銘柄符号", "品目", "札幌市", "東京都区部"]);
  assert.deepEqual(["H70", "I70", "J70", "K70", "L70", "M70", "N70", "AM70"].map((ref) => s.cell(ref)),
    [2026001111, "2026年11月", 1341, "鶏卵", "1パック･10個", null, "円", 324]);
  assert.deepEqual(["J64", "K64", "M64", "AM64"].map((ref) => s.cell(ref)), [1303, "牛乳", "2026.1", 260]);
  assert.deepEqual(["J14", "K14", "AM14"].map((ref) => s.cell(ref)), [1021, "食パン", 574]);
});

test("the real table, part 3: Tokyo's price of petrol", () => {
  const [s] = read("city-2026-11-part3.xlsx");
  assert.equal(s.name, "B001-3");
  assert.deepEqual(["AM11", "J111", "K111", "L111", "AM111"].map((ref) => s.cell(ref)), ["東京都区部", 7301, "ガソリン", "1L", 172]);
});

// ---- What it refuses

for (const [file, message] of [["formula.xlsx", /B2.*formula/], ["inline-string.xlsx", /A2.*inline/], ["doctype.xlsx", /DOCTYPE/], ["bomb.xlsx", /over \d+ bytes/], ["encrypted.xlsx", /encrypted/], ["page.html", /not a workbook/]] as const)
  test(`refuses ${file}`, () => assert.throws(() => read(file), message));

test("too many entries", () => assert.throws(() => readWorkbook(bytes("small.xlsx"), { maxEntryBytes: 20_000_000, maxEntries: 2 }), /entries/));

for (const [file, message] of [
  // a cell, named in the message
  ["boolean.xlsx", /B2.*boolean/],
  ["error-cell.xlsx", /B2.*error value/],
  ["cell-type.xlsx", /B2.*type "d"/],
  ["number-form.xlsx", /B2.*not a plain number.*3\.24E2/],
  ["huge-number.xlsx", /B2.*not a plain number/],
  ["two-values.xlsx", /B2.*one value/],
  ["mixed-value.xlsx", /sheet2.*text and elements.*"v"/],
  ["shared-index.xlsx", /A2.*no shared string "99"/],
  ["duplicate-cell.xlsx", /B2.*twice/],
  ["duplicate-row.xlsx", /row 2 twice/],
  ["stray-text.xlsx", /B2.*"324" where only <v>/],
  ["stray-element.xlsx", /row 2.*"choice" where only <c>/],
  ["wrong-row.xlsx", /B3.*in row 2/],
  ["no-reference.xlsx", /row 2.*without a reference/],
  ["no-row-number.xlsx", /row without a number/],
  // a part
  ["no-sheet-data.xlsx", /"data".*sheetData/],
  ["sheet-outside.xlsx", /"ghost".*not in the file/],
  ["sheet-external.xlsx", /"ghost".*not in the file/],
  ["stray-string.xlsx", /sharedStrings.*"note"/],
  ["unknown-entity.xlsx", /sharedStrings.*&nbsp;/],
  ["bad-reference.xlsx", /sharedStrings.*&#x110000;/],
  ["cdata.xlsx", /sharedStrings.*CDATA/],
  ["broken-xml.xlsx", /sheet2.*<\/sheetData>/],
  ["cut-xml.xlsx", /sheet2.*not one whole/],
  ["bad-utf8.xlsx", /sharedStrings.*UTF-8/],
  // the container
  ["bomb-declared.xlsx", /sharedStrings.*over 20000000 bytes/],
  ["bad-crc.xlsx", /sheet2.*checksum/],
  ["duplicate-entry.xlsx", /sheet2.*twice/],
  ["method.xlsx", /sharedStrings.*method 12/],
  ["zip64.xlsx", /zip64/],
  ["comment.xlsx", /not a workbook/],
  ["not-a-workbook.zip", /not a workbook.*xl\/workbook\.xml/],
] as const)
  test(`refuses ${file}`, () => assert.throws(() => read(file), message));

test("both limits are the caller's", () => {
  assert.equal(readWorkbook(bytes("small.xlsx"), { ...LIMITS, maxEntries: 9 }).length, 2);
  assert.throws(() => readWorkbook(bytes("small.xlsx"), { ...LIMITS, maxEntries: 8 }), /9 entries.*8/);
  for (const name of ["small.xlsx", "stored.xlsx"])
    assert.throws(() => readWorkbook(bytes(name), { ...LIMITS, maxEntryBytes: 500 }), /over 500 bytes/, name);
});

test("a directory with more entries than the end record counts is damaged", () => {
  const file = Uint8Array.from(bytes("small.xlsx"));
  const count = file.length - 22 + 10;
  assert.equal(file[count], 9);
  file[count] = 8;
  assert.throws(() => readWorkbook(file, LIMITS), /directory is damaged/);
});

test("a download cut short is no workbook, wherever it was cut", () => {
  const good = bytes("small.xlsx");
  for (let length = 0; length < good.length; length++)
    assert.throws(() => readWorkbook(good.subarray(0, length), LIMITS), /not a workbook/, `${length} bytes`);
});

test("one damaged byte is refused in the reader's own words, or changes nothing", () => {
  const values = (file: Uint8Array) =>
    JSON.stringify(readWorkbook(file, LIMITS).map((s) => [s.name, [...s.rows()].map((r) => [r.row, ...r.cells])]));
  const good = bytes("small.xlsx");
  const expected = values(good);
  let refused = 0;
  for (let at = 0; at < good.length; at++) {
    const damaged = Uint8Array.from(good);
    damaged[at] ^= 0xff;
    let seen = expected;
    try {
      seen = values(damaged);
    } catch (error) {
      refused++;
      assert.equal((error as Error).name, "Error", `byte ${at}: ${error}`);
    }
    assert.equal(seen, expected, `byte ${at}`);
  }
  assert.ok(refused > good.length / 3, `only ${refused} of ${good.length} refused`);
});

test("a message stays short and on one line, whatever the file says", () =>
  assert.throws(() => read("log-line.xlsx"), (error: Error) => /B2.*boolean/.test(error.message) && !/[\r\n]/.test(error.message) && error.message.length < 200));
