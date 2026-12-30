// Reads an .xlsx workbook with nothing but Node.
//
// The file is a zip archive of XML parts. This reader knows the little of both formats that an
// official price table uses, and refuses everything else: a number that was read wrongly looks
// exactly like one that was read well. A refusal is an error that names the place in the file.
//
// Task T3a of coordination/plans/2026-12-30-spikes-and-first-slice.md.

import { crc32, inflateRawSync } from "node:zlib";

export interface Sheet {
  name: string;
  /** The value at a reference such as "B2"; null where the file has none. */
  cell(ref: string): string | number | null;
  /** The rows of the file, their values keyed by column letters. A cell without a value is left out. */
  rows(): Iterable<{ row: number; cells: Map<string, string | number> }>;
}

const BOOK = "xl/workbook.xml";
const LINKS = "xl/_rels/workbook.xml.rels";
const STRINGS = "xl/sharedStrings.xml";

/** The sheets of a workbook, in the order of its tabs. A hidden sheet is left out: whoever opens the file does not see it. */
export function readWorkbook(bytes: Uint8Array, limits: { maxEntryBytes: number; maxEntries: number }): Sheet[] {
  const entries = readDirectory(bytes, limits.maxEntries);
  if (!entries.has(BOOK)) throw new Error(`not a workbook: there is no ${BOOK} in it`);
  const open = (name: string): XmlElement => {
    const entry = entries.get(name);
    if (!entry) throw new Error(`${quote(name)} is not in the file`);
    return parseXml(quote(name), readEntry(bytes, name, entry, limits.maxEntryBytes));
  };

  const sheets = open(BOOK).children.find((child) => child.name === "sheets");
  if (!sheets) throw new Error(`${BOOK}: no <sheets>`);

  // Where the part of each sheet is. A relationship that leads out of the file is ignored.
  const parts = new Map<string, string>();
  for (const { attributes } of only("Relationship", open(LINKS), LINKS)) {
    const target = attributes.get("Target") ?? "";
    if (attributes.get("Type")?.endsWith("/worksheet") && attributes.get("TargetMode") !== "External")
      parts.set(attributes.get("Id") ?? "", target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  }

  // A workbook without a single text has no part for them.
  const strings = entries.has(STRINGS) ? only("si", open(STRINGS), STRINGS).map(sharedString) : [];

  const visible = only("sheet", sheets, BOOK).filter(({ attributes }) => (attributes.get("state") ?? "visible") === "visible");
  return visible.map(({ attributes }) => {
    const name = attributes.get("name") ?? "";
    const part = parts.get(attributes.get("r:id") ?? "") ?? "";
    if (!entries.has(part)) throw new Error(`sheet ${quote(name)}: its part is not in the file`);
    return readSheet(name, open(part), strings);
  });
}

// ---- The sheet

const REFERENCE = /^([A-Z]{1,3})([1-9]\d{0,6})$/;
const ROW_NUMBER = /^[1-9]\d{0,6}$/;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;
const REFUSED_TYPES = new Map([["inlineStr", "an inline string"], ["b", "a boolean"], ["e", "an error value"]]);

function readSheet(name: string, root: XmlElement, strings: string[]): Sheet {
  const where = `sheet ${quote(name)}`;
  const data = root.children.find((child) => child.name === "sheetData");
  if (!data) throw new Error(`${where}: no <sheetData>`);

  const rows = new Map<number, Map<string, string | number>>();
  for (const row of only("row", data, where)) {
    const number = row.attributes.get("r") ?? "";
    if (!ROW_NUMBER.test(number)) throw new Error(`${where}: a row without a number`);
    if (rows.has(Number(number))) throw new Error(`${where}: row ${number} twice`);
    const cells = new Map<string, string | number>();
    // A cell is known by its reference alone: empty cells are simply not in the file.
    for (const cell of only("c", row, `${where}, row ${number}`)) {
      const [ref, column, line] = REFERENCE.exec(cell.attributes.get("r") ?? "") ?? [];
      if (!ref || !column) throw new Error(`${where}, row ${number}: a cell without a reference`);
      if (line !== number) throw new Error(`${where}, ${ref}: found in row ${number}`);
      if (cells.has(column)) throw new Error(`${where}, ${ref}: twice`);
      const value = cellValue(cell, `${where}, ${ref}`, strings);
      if (value !== null) cells.set(column, value);
    }
    rows.set(Number(number), cells);
  }

  return {
    name,
    cell(ref) {
      const [, column, line] = REFERENCE.exec(ref) ?? [];
      if (!column) throw new Error(`not a cell reference: ${quote(ref)}`);
      return rows.get(Number(line))?.get(column) ?? null;
    },
    *rows() {
      for (const [row, cells] of rows) yield { row, cells };
    },
  };
}

/** A shared string or a plain number; null for a cell that only carries a style. */
function cellValue(cell: XmlElement, where: string, strings: string[]): string | number | null {
  const type = cell.attributes.get("t") ?? "n";
  // A formula keeps its last result beside it, and nothing says whether that result is up to date.
  if (cell.children.some((child) => child.name === "f")) throw new Error(`${where}: a formula is not accepted`);
  if (type !== "s" && type !== "n") throw new Error(`${where}: ${REFUSED_TYPES.get(type) ?? `a cell of type ${quote(type)}`} is not accepted`);

  const values = only("v", cell, where);
  if (values.length === 0) return null;
  if (values.length > 1) throw new Error(`${where}: more than one value`);
  const text = values[0].text;

  if (type === "s") {
    const string = PLAIN_NUMBER.test(text) ? strings[Number(text)] : undefined;
    if (string === undefined) throw new Error(`${where}: there is no shared string ${quote(text)}`);
    return string;
  }
  const number = PLAIN_NUMBER.test(text) ? Number(text) : NaN;
  if (!Number.isFinite(number)) throw new Error(`${where}: not a plain number: ${quote(text)}`);
  return number;
}

/** A shared string is its own text, or that of its runs. The text inside <rPh> says how a word is read; it is no part of the word. */
function sharedString(item: XmlElement): string {
  let text = "";
  for (const child of item.children) {
    if (child.name === "t") text += child.text;
    else if (child.name === "r") for (const part of child.children) text += part.name === "t" ? part.text : "";
    else if (child.name !== "rPh" && child.name !== "phoneticPr") throw new Error(`${STRINGS}: ${quote(child.name)} in a shared string`);
  }
  return text;
}

// ---- XML

interface XmlElement {
  name: string;
  attributes: Map<string, string>;
  children: XmlElement[];
  text: string;
}

const DECLARATION = /^<\?xml\s[^<>]*\?>/;
const TAG = /<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[A-Za-z_][\w.:-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
const ATTRIBUTE = /([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITIES = new Map([["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"]]);

/**
 * The root element of an XML part. Tags, attributes and text are all it knows. Anything else that starts
 * with "<" is an error, a DOCTYPE above all, so no file can define an entity or name another file.
 */
function parseXml(where: string, xml: string): XmlElement {
  const top: XmlElement = { name: "", attributes: new Map(), children: [], text: "" };
  const open = [top];
  let at = DECLARATION.exec(xml)?.[0].length ?? 0;
  while (at < xml.length) {
    const inside = open[open.length - 1];
    const next = xml.indexOf("<", at);
    inside.text += decode(where, xml.slice(at, next < 0 ? xml.length : next));
    if (next < 0) break;

    TAG.lastIndex = next;
    const tag = TAG.exec(xml);
    if (!tag) throw new Error(`${where}: ${quote(xml.slice(next))} is not accepted`);
    const [whole, closing, name, attributes, empty] = tag;
    if (closing) {
      if (name !== inside.name) throw new Error(`${where}: ${quote(whole)} while ${quote(inside.name)} is open`);
      if (inside.children.length > 0 && inside.text.trim() !== "") throw new Error(`${where}: text and elements side by side in ${quote(name)}`);
      open.pop();
    } else {
      const element: XmlElement = { name, attributes: new Map(), children: [], text: "" };
      for (const [, key, double, single] of attributes.matchAll(ATTRIBUTE)) element.attributes.set(key, decode(where, double ?? single));
      inside.children.push(element);
      if (!empty) open.push(element);
    }
    at = next + whole.length;
  }
  if (open.length !== 1 || top.children.length !== 1) throw new Error(`${where}: not one whole XML document`);
  return top.children[0];
}

/** The children of an element that may hold one kind of element and nothing else. */
function only(kind: string, parent: XmlElement, where: string): XmlElement[] {
  const other = parent.text.trim() || parent.children.find((child) => child.name !== kind)?.name;
  if (other) throw new Error(`${where}: ${quote(other)} where only <${kind}> belongs`);
  return parent.children;
}

/** Text with its references resolved: the five names that XML itself has, and character numbers. */
function decode(where: string, text: string): string {
  return text.replace(/&([^;&]*);?/g, (whole, name: string) => {
    const code = /^#\d+$/.test(name) ? Number(name.slice(1)) : /^#x[\dA-Fa-f]+$/.test(name) ? parseInt(name.slice(2), 16) : 0;
    const character = ENTITIES.get(name) ?? (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "");
    if (!character || !whole.endsWith(";")) throw new Error(`${where}: ${quote(whole)} is not accepted`);
    return character;
  });
}

// ---- The zip archive

interface Entry {
  method: number;
  crc: number;
  packed: number;
  size: number;
  offset: number;
}

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** What the archive holds, by name, from the directory at its end. */
function readDirectory(bytes: Uint8Array, maxEntries: number): Map<string, Entry> {
  const view = viewOf(bytes);
  // The end record is looked for in one place, the last 22 bytes. A zip may carry a comment after it;
  // the files we read never do, and a download that was cut short has no end record there.
  const end = bytes.length - 22;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) throw new Error("not a workbook: it does not end as a zip archive does");
  if (end >= 20 && view.getUint32(end - 20, true) === 0x07064b50) throw new Error("a zip64 archive is not accepted");
  const count = view.getUint16(end + 10, true);
  if (count > maxEntries) throw new Error(`${count} entries in the archive, more than ${maxEntries}`);

  const entries = new Map<string, Entry>();
  let at = view.getUint32(end + 16, true);
  for (let n = 0; n < count; n++) {
    if (at + 46 > end || view.getUint32(at, true) !== 0x02014b50) throw new Error("not a workbook: its zip directory is damaged");
    const nameEnd = at + 46 + view.getUint16(at + 28, true);
    const name = decodeUtf8(bytes.subarray(at + 46, nameEnd), "a name in the zip directory");
    const method = view.getUint16(at + 10, true);
    if (view.getUint16(at + 8, true) & 1) throw new Error(`${quote(name)} is encrypted`);
    if (method !== 0 && method !== 8) throw new Error(`${quote(name)}: compression method ${method} is not accepted`);
    if (entries.has(name)) throw new Error(`${quote(name)} is in the archive twice`);
    entries.set(name, {
      method,
      crc: view.getUint32(at + 16, true),
      packed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    });
    at = nameEnd + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  if (at !== end) throw new Error("not a workbook: its zip directory is damaged");
  return entries;
}

/** The text of one entry, once its checksum is right. */
function readEntry(bytes: Uint8Array, name: string, entry: Entry, maxBytes: number): string {
  const { method, crc, packed, size, offset } = entry;
  const tooLarge = `${quote(name)} is over ${maxBytes} bytes`;
  if (size > maxBytes) throw new Error(tooLarge);
  const view = viewOf(bytes);
  if (offset + 30 > bytes.length || view.getUint32(offset, true) !== 0x04034b50) throw new Error(`${quote(name)} is not where the zip directory says`);
  // The lengths are those of the entry's own header: Excel pads it with bytes the directory does not mention.
  const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
  let content: Uint8Array = bytes.subarray(start, start + packed);
  if (method === 8) {
    try {
      // The size above is only what the file says of itself, so the limit holds here too.
      content = inflateRawSync(content, { maxOutputLength: maxBytes });
    } catch (cause) {
      throw new Error((cause as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" ? tooLarge : `${quote(name)} is damaged`, { cause });
    }
  }
  if (crc32(content) !== crc) throw new Error(`${quote(name)} is damaged: wrong checksum`);
  return decodeUtf8(content, quote(name));
}

const UTF8 = new TextDecoder("utf-8", { fatal: true });

function decodeUtf8(bytes: Uint8Array, where: string): string {
  try {
    return UTF8.decode(bytes);
  } catch (cause) {
    throw new Error(`${where} is not UTF-8`, { cause });
  }
}

/** Words from outside, fit for a message: at most forty characters, on one line. */
export function quote(words: string): string {
  return JSON.stringify(words.slice(0, 40));
}
