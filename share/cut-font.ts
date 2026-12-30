// Cuts the heavy Japanese face down to the characters this site can show. By hand, in the folder app/, after
// `npm run build`, whenever a test says that a character is missing:
//
//     node share/cut-font.ts <folder of the package @expo-google-fonts/noto-sans-jp>
//
// The package (0.4.4, Noto Sans JP, SIL Open Font License 1.1) stays outside app/, and so does hb-subset, a program
// of HarfBuzz that must be installed. Writes public/fonts/site-ja.woff2, its licence, and share/site-ja.txt, the
// characters in it. The licence reserves the name "Source", which neither the file nor its family uses.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

/** Japanese writing and its marks: what Archivo has no letters for. */
const JAPANESE = /[⺀-⿕　-ヿㇰ-ㇿ㐀-鿿豈-﫿！-￦]/gu;

/** What the author gives (src/about/author.ts, and class "own" on the page) stands in the reader's own font. */
const OWN = /<(span|a)\b[^>]*\bclass="?own\b[^>]*>[^<]*<\/\1>/g;
/** Every Japanese character in the pages, in the code that writes them (other months take other words) and in the data they name. */
export function charactersOf(roots: string[]): string[] {
  const found = new Set<string>();
  for (const root of roots) for (const entry of readdirSync(root, { recursive: true, withFileTypes: true }))
    if (entry.isFile() && /\.(?:html|js|ts|astro|json)$/.test(entry.name) && !(entry.name === "author.ts" && entry.parentPath.endsWith("about"))) for (const c of readFileSync(join(entry.parentPath, entry.name), "utf8").replaceAll(OWN, "").match(JAPANESE) ?? []) found.add(c);
  return [...found].sort();
}
export const ROOTS = ["dist", "src", "data/things"];

/** The places of the table names we meet in the list of the WOFF2 specification, 4.1. */
const KNOWN = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ", "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS", "GSUB"];
const base128 = (n: number): number[] => { const out = [n & 127]; while ((n = Math.floor(n / 128)) > 0) out.unshift((n & 127) | 128); return out; };
/** A TrueType file as WOFF2, with its outlines as they are ("null transform"). */
export function pack(font: Buffer): Buffer {
  const count = font.readUInt16BE(4), tables = Array.from({ length: count }, (_, i) => { const at = 12 + i * 16; return { tag: font.toString("latin1", at, at + 4), bytes: font.subarray(font.readUInt32BE(at + 8), font.readUInt32BE(at + 8) + font.readUInt32BE(at + 12)) }; });
  tables.sort((a, b) => (a.tag < b.tag ? -1 : 1)); // the outlines, glyf, come right before their places, loca
  const list = Buffer.from(tables.flatMap(({ tag, bytes }) => { const n = KNOWN.indexOf(tag), whole = tag === "glyf" || tag === "loca" ? 3 << 6 : 0; return [(n < 0 ? 63 : n) | whole, ...(n < 0 ? Buffer.from(tag, "latin1") : []), ...base128(bytes.length)]; }));
  const raw = Buffer.concat(tables.map(({ bytes }) => bytes)), packed = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
  const size = 48 + list.length + packed.length, length = (size + 3) & ~3, out = Buffer.alloc(length);
  out.write("wOF2", 0, "latin1"); font.copy(out, 4, 0, 4); out.writeUInt32BE(length, 8); out.writeUInt16BE(count, 12);
  out.writeUInt32BE(12 + count * 16 + tables.reduce((sum, { bytes }) => sum + ((bytes.length + 3) & ~3), 0), 16); out.writeUInt32BE(packed.length, 20); out.writeUInt16BE(1, 24);
  list.copy(out, 48); packed.copy(out, 48 + list.length);
  return out;
}

if (import.meta.main) {
  const [from] = process.argv.slice(2); if (!from) throw new Error("cut-font: say where the package @expo-google-fonts/noto-sans-jp is");
  const folder = mkdtempSync(join(tmpdir(), "font-")), cut = join(folder, "cut.ttf"), letters = charactersOf(ROOTS).join("");
  try {
    writeFileSync(join(folder, "letters.txt"), letters);
    execFileSync("hb-subset", [`--text-file=${join(folder, "letters.txt")}`, "--layout-features=palt,kern", "--no-hinting", "--desubroutinize", `--output-file=${cut}`, join(from, "900Black/NotoSansJP_900Black.ttf")]);
    writeFileSync("public/fonts/site-ja.woff2", pack(readFileSync(cut)));
  } finally { rmSync(folder, { recursive: true, force: true }); }
  copyFileSync(join(from, "LICENSE_FONT"), "public/fonts/LICENSE-site-ja"); writeFileSync("share/site-ja.txt", `${letters}\n`);
  console.log(`${letters.length} characters, ${readFileSync("public/fonts/site-ja.woff2").length} bytes`);
}
