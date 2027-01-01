// What must not leave this machine. After the first push nothing can be taken back, so this reads every
// file git would take, inside zip files too, and refuses what it cannot read: look at a picture or a font
// first (its hidden fields can hold a name or a place), then teach this file to read its kind.
// A finding says where and what kind, and never repeats what it found: the log will be public.
// `node scripts/scan-tree.ts` reads this folder, `node scripts/scan-tree.ts dist` the built site.
// No pattern knows a person's name: PRIVATE_WORDS_FILE may name a file outside this folder with one word
// or name a line, and these are searched for too.
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import { inflateRawSync } from "node:zlib";
import { report } from "./report.ts";

// --- the files git would take --------------------------------------------------------

interface IgnoreRule { pattern: RegExp; foldersOnly: boolean; takesBack: boolean }

/** .gitignore, as far as ours goes. A line this cannot read stops the scan: a wrong guess would hide a file that git pushes. */
function ignoreRules(dir: string): IgnoreRule[] {
  const path = join(dir, ".gitignore");
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split("\n").flatMap((line, i) => {
    if (line === "" || line.startsWith("#")) return [];
    const [, back, body, slash] = /^(!?)(\/?[\w.*-]+(?:\/[\w.*-]+)*)(\/?)$/.exec(line) ?? [];
    if (body === undefined || body.includes("**")) throw new Error(`.gitignore:${i + 1}: the scan cannot read this line`);
    const words = body.replace(/^\//, "").replaceAll(".", "\\.").replaceAll("*", "[^/]*");
    // A name without a slash counts at every depth, a path only from the top.
    return [{ pattern: new RegExp(`${body.includes("/") ? "^" : "(?:^|/)"}${words}$`), foldersOnly: slash === "/", takesBack: back === "!" }];
  });
}

/** As git does it: the last line that fits decides, and a folder that is left out is not entered. */
export function filesOf(dir: string, kinds: Kind[] = KINDS): string[] {
  const rules = ignoreRules(dir);
  const walk = (folder: string): string[] =>
    readdirSync(join(dir, folder), { withFileTypes: true }).flatMap((entry) => {
      const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
      const last = rules.findLast((rule) => (entry.isDirectory() || !rule.foldersOnly) && rule.pattern.test(path));
      if (path === ".git" || last?.takesBack === false) return [];
      if (path.endsWith("/.gitignore")) throw new Error(`${shownName(path, kinds) ?? path}: the scan reads only the .gitignore at the top`);
      return entry.isDirectory() ? walk(path) : [path];
    });
  return walk("").sort();
}

// --- what may not stand in a line ------------------------------------------------------

/** Rulers and padding repeat a few characters; keys and checksums do not. */
const isVaried = (run: string): boolean => new Set(run).size >= 8;
/** Small letters, capitals and digits by turns: words and paths change over less often than keys do. */
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i; // Excel gives every sheet one; it counts only after a word such as secret
const isMixed = (run: string): boolean => run.length >= 32 && !UUID.test(run) && (run.match(/[a-z](?=[A-Z0-9])|[A-Z](?=[0-9])|[0-9](?=[A-Za-z])/g) ?? []).length >= 8;
const isKey = (run: string): boolean => ((run.length >= 40 || /[0-9a-f]{32}/i.test(run)) && isVaried(run)) || isMixed(run);

const TOKEN = /(?<![A-Za-z0-9])(?:(?:gh[opsur]|github_pat|cf[a-z]{1,4}|sk|rk)_[A-Za-z0-9_]{20,}|npm_[A-Za-z0-9]{20,}|(?:sk|glpat|xox[a-z])-[A-Za-z0-9_-]{20,}|A[KS]IA[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{30,})|_(?:authToken|auth|password)\s*=/;
const LONG_RUN = "a long run of letters and digits, as in a key";
/** `password: …`, `"apiKey": "…"`, `AWS_SECRET_ACCESS_KEY=…`: 8 or more characters after such a word. Code calls functions and names types there. */
const AFTER = "a value after a word such as password or token";
const AFTER_JAPANESE = /パスワード\s*(?:は|[:：=])\s*[「"']?[\x21-\x7e]{8,}/;
const AFTER_A_WORD = /(?:pass(?:word|wd|phrase)|(?<![a-z])(?:pass|pwd)(?![a-z])|secret|token|credential|(?:api|access|private|account)[_-]?key)[\w-]*["']?\s*(?:[:：]|=(?![=>]))\s*(?:(["'`])(?!\$\{)(?:(?!\1).){8,}\1|(?![/(["'`{$<])(?:(?![(){}<>[\];,"'`])\S){8,}(?![\w(.[]))/i;
const LOGIN = /\b(?:[Bb]asic|[Bb]earer|BASIC|BEARER)\s+(?=[\w+/.~-]*(?:\d|=|[a-z][A-Z]))[\w+/.~-]{8,}/;
const PHONE = /(?<![\w.+-])(?:0\d{1,4}-\d{1,4}-\d{4}|0[5789]0\d{8}|\(?\d{3}\)?[ -]\d{3}-\d{4})(?![\w-])|(?<![\w.])\+\d{1,3}(?:[ -]?\(?\d{1,4}\)?)(?:[ -]\d{3,4}){2}(?![\w-])|\+81\d{9,10}(?!\d)/;
/** With its value: after the header's or the browser's own name, or by the names Cloudflare and GitHub give theirs. */
const COOKIE = /\bcookie["']?\s*[:=]\s*["'`]?[\w-]+=[\w%+/.-]{8,}|\b(?:CF_Authorization|cf_clearance|__cf_bm|vses2|user_session|__Host-user_session_same_site|_gh_sess)["']?\s*[:=]\s*["']?[\w%+/.-]{8,}/i;
const JWT = /\beyJ[\w-]{5,}\.eyJ[\w-]{5,}\.[\w-]{5,}/;
/** After the sign any word is a name; after the word alone, a year or two capitals make it one. */
const COPYRIGHT = /(?:©|&copy;)[\s\d,–-]*\p{L}|\b(?:[Cc]opyright|COPYRIGHT)\s+(?:\([Cc]\)[\s\d,–-]*\p{L}|(?:\d{4}[\s,–-]*)+\p{L}|by\s+\p{L}|\p{Lu}\p{Ll}*\s+\p{Lu}(?!older))/u;
const AUTHOR = /["']author["']\s*:\s*(?:["'][^"'\s]|\{)|\bname=["']author["'][^>]*content=["'][^"'\s]|content=["'][^"'\s][^>]*name=["']author["']|@author\s+\p{L}/iu;
type Kind = [kind: string, found: (line: string) => boolean];
const KINDS: Kind[] = [
  ["a home folder", (line) => /[/\\-]Users[/\\-]+[\p{L}\p{N}_]|(?<!\w)\/home\/[\p{L}\p{N}_]/u.test(line) || /(?<!\w)(?:[a-z]:)?[/\\]+users[/\\]+[\p{L}\p{N}_]/iu.test(line)],
  ["an email address", (line) => /[\p{L}\p{N}_.+\]-](?:[@＠]|%40|&#64;|&#x40;)(?:[\p{L}\p{N}_-]+\.)+\p{L}{2}/iu.test(line)],
  ["a phone number", (line) => PHONE.test(line)],
  [AFTER, (line) => AFTER_A_WORD.test(line) || AFTER_JAPANESE.test(line) || LOGIN.test(line)],
  ["a session's cookie", (line) => COOKIE.test(line) || JWT.test(line)],
  ["the account's part of the site's address", (line) => /(?<![\w:<])[a-z0-9][a-z0-9-]*\.workers\.dev\b/i.test(line)],
  ["a webhook", (line) => /hooks\.slack\.com\/\w+\/\S/i.test(line)],
  ["an SSH key", (line) => /\b(?:ssh-\w+|ecdsa-sha2-\S+)\s+AAAA/.test(line)],
  ["a token", (line) => TOKEN.test(line)],
  ["a private key", (line) => /-----BEGIN (?:\w+ )*PRIVATE KEY/.test(line)],
  [LONG_RUN, (line) => line.split(/[^A-Za-z0-9_-]+/).some(isKey)],
  ["the name of an author, a company or a manager", (line) => /<(?:dc:creator|cp:lastModifiedBy|Company|Manager)(?:\s[^>]*)?>\s*[^<\s]/.test(line) || AUTHOR.test(line) || COPYRIGHT.test(line)],
];

/** The site's fonts and share pictures, by their place in public/ and in the built site. All were read on 2026-12-30: the
    fonts name only their makers, the version and the styles, and the pictures hold no text. A new or changed file is read first, too. */
const KNOWN: Record<string, string> = {
  "fonts/archivo.woff2": "e3a28eade21a900c7155a247757f4b2834c07bb7ef07ad7efa55cebaac1e8f5e",
  "fonts/site-ja.woff2": "d310d79fcd0d29f1bba815efd1db3be68ba88aeeaf65a66606a17c08ad0781ff",
  "share/readme-home.png": "083bae3831db0300fbebf9e423ddc91a5f594b6b3ea8d98eb1b8691c9660f8b8", // for README.md, not for visitors
  "share-en.png": "07afefa763ea1660a04dd675ed8b021aa9ff0cf0323f1748eeb5f0677ed2ccd6",
  "share-ja.png": "b65ab9068f0b715d5302d7a38cccdbee958b354ed1d583d92d3dbe8e42d01b79",
};
function isKnown(path: string, bytes: Buffer): boolean {
  const name = path.replace(/^public\//, "");
  return Object.hasOwn(KNOWN, name) && createHash("sha256").update(bytes).digest("hex") === KNOWN[name];
}

const BOT = ["41898282+github-actions[bot]", "users.noreply.github.com"].join("@");
const PUBLIC_ADDRESS = ["https://pukapuka.kabir-gaire123", "workers.dev"].join(".");
/** The line without what may stand there: each exception is as narrow as its reason. */
function withoutAllowed(path: string, line: string): string {
  if (path === "README.md" || path === "package.json") return line.replaceAll(PUBLIC_ADDRESS, "").replaceAll(PUBLIC_ADDRESS.slice(8), ""); // the owner made it public on 2027-01-02
  const own = process.env.SITE_ADDRESS; // set only while the final site is read: its pages name their own address, and no other
  if (own && /^(?:(?:en|ja)\/.*)?index\.html$/.test(path)) return line.replaceAll(own, "");
  if (/^\.github\/workflows\/(?:daily|watch|weekly)\.yml$/.test(path)) return line.replace(/^(\s*(?:- )?uses: [\w/-]+)@[0-9a-f]{40}(?=\s|$)/, "$1").replace(BOT, "");
  if (/^data\/seed\/[^/]+\.json$/.test(path)) return line.replaceAll(/("sha256":\s*)"[0-9a-f]{64}"/g, "$1");
  if (/^(?:public\/)?fonts\/LICENSE-[a-z-]+$/.test(path)) return line.replace(/(?:^|: )Copyright (?:2020 The Archivo Project Authors|2014-2021 Adobe) /g, "");
  if (path === "scripts/check-workflows.ts") return line.replace(/^(\s*\{ uses: "actions\/[a-z-]+)@[0-9a-f]{40}"/, "$1");
  if (path === "scripts/scan-tree.ts") return Object.values(KNOWN).reduce((left, sum) => left.replace(`"${sum}"`, ""), line);
  return line;
}

type Found = [line: number, kind: string];
const kindsIn = (path: string, text: string, kinds: Kind[]): Found[] =>
  text.split("\n").flatMap((line, i) => {
    const left = withoutAllowed(path, line);
    const here = kinds.filter(([kind, found]) => !(kind === LONG_RUN && path === "package-lock.json") && found(left)).map(([kind]) => kind);
    const secret = ["a token", LONG_RUN, AFTER].find((kind) => here.includes(kind)); // one value is said once, by its closest name
    return here.filter((kind) => kind === secret || (kind !== LONG_RUN && kind !== AFTER)).map((kind): Found => [i + 1, kind]);
  });

// --- reading -------------------------------------------------------------------------

/** Without its zero bytes, text in two-byte form reads like any other. */
const textOf = (bytes: Buffer): string => bytes.toString("utf8").replaceAll("\0", "");
const UNREADABLE: Found = [0, "something that is no text, which the scan cannot read"];

const MAX_PART = 64 * 1024 * 1024;
const [HEADER, NEXT] = [Buffer.from("PK\x03\x04", "latin1"), Buffer.from("PK", "latin1")];
/** What a zip file holds (a workbook is one): each part unpacked, or null when it cannot be, and the bytes around them, where the names stand. */
function open(zip: Buffer): { parts: (Buffer | null)[]; around: Buffer } {
  const parts: (Buffer | null)[] = [], around: Buffer[] = [];
  let done = 0;
  for (let at = 0; at !== -1 && at + 30 <= zip.length; at = zip.indexOf(HEADER, done)) {
    const start = at + 30 + zip.readUInt16LE(at + 26) + zip.readUInt16LE(at + 28);
    around.push(zip.subarray(done, start));
    if (zip.readUInt16LE(at + 8) === 0) { // not packed; without a size it ends where the next record begins
      const size = zip.readUInt32LE(at + 18), next = zip.indexOf(NEXT, start);
      done = size > 0 ? start + size : next === -1 ? zip.length : next;
      parts.push(zip.subarray(start, done));
      continue;
    }
    try {
      const { buffer, engine } = inflateRawSync(zip.subarray(start), { maxOutputLength: MAX_PART, info: true }) as unknown as { buffer: Buffer; engine: { bytesWritten: number } };
      parts.push(buffer);
      done = start + engine.bytesWritten;
    } catch {
      parts.push(null);
      done = start;
    }
  }
  return { parts, around: Buffer.concat([...around, zip.subarray(done)]) };
}

function findingsIn(path: string, bytes: Buffer, kinds: Kind[]): Found[] {
  if (isKnown(path, bytes)) return [];
  if (bytes.subarray(0, 4).equals(HEADER)) {
    const { parts, around } = open(bytes);
    const inside = [...kindsIn("", textOf(around), kinds), ...parts.flatMap((part) => (part === null ? [UNREADABLE] : findingsIn("", part, kinds)))];
    return inside.map(([, kind]) => [0, kind]);
  }
  const text = textOf(bytes);
  return [...kindsIn(path, text, kinds), ...(/[\x01-\x08\x0e-\x1f]/.test(text) ? [UNREADABLE] : [])];
}

/** What to say instead of a .gitignore's path when that must not be shown, or null. */
const shownName = (path: string, kinds: Kind[]): string | null => { const [first] = kindsIn("", path, kinds); return first ? `a .gitignore in a folder whose name holds ${first[1]}` : null; };

/** The folder above the first name that may not stand there: the finding must not repeat the name. */
function badName(path: string, kinds: Kind[]): string[] {
  const names = path.split("/");
  for (let i = 1; i <= names.length; i++) {
    const [first] = kindsIn("", names.slice(0, i).join("/"), kinds);
    if (first) return [`${names.slice(0, i - 1).join("/") || "."}: the name of a file or folder in it holds ${first[1]}; nothing under that name was read`];
  }
  return [];
}

function scanFile(dir: string, path: string, kinds: Kind[]): string[] {
  const named = badName(path, kinds);
  if (named.length > 0) return named;
  const full = join(dir, path);
  if (lstatSync(full).isSymbolicLink()) return kindsIn("", readlinkSync(full), kinds).map(([, kind]) => `${path}: the link leads to ${kind}`);
  return findingsIn(path, readFileSync(full), kinds).map(([line, kind]) => (line === 0 ? `${path}: holds ${kind}` : `${path}:${line}: ${kind}`));
}

const kindsWith = (privateWords: RegExp[]): Kind[] => [...KINDS, ["a private word", (line) => privateWords.some((word) => word.test(line.normalize("NFKC")))]];

export function scanTree(dir: string, privateWords: RegExp[] = []): string[] {
  const kinds = kindsWith(privateWords), files = filesOf(dir, kinds);
  return files.length === 0 ? [`${dir}: holds no file`] : [...new Set(files.flatMap((path) => scanFile(dir, path, kinds)))];
}

/** The words of the private file. No message names the file: its path can hold a name, too. */
function readWords(file: string): RegExp[] {
  let text: string, fromHere: string;
  try { text = readFileSync(file, "utf8"); fromHere = relative(realpathSync("."), realpathSync(file)); } catch { throw new Error("PRIVATE_WORDS_FILE cannot be read"); }
  if (fromHere !== ".." && !fromHere.startsWith("../") && !isAbsolute(fromHere)) throw new Error("PRIVATE_WORDS_FILE lies in this folder: keep it outside, or it is pushed");
  const words = text.normalize("NFKC").split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
  if (words.length === 0) throw new Error("PRIVATE_WORDS_FILE holds no word");
  return words.map((word) => {
    // "Jane Roe" is found as jane_roe and JaneRoe too, but not inside a longer word; Japanese has no such borders.
    const pattern = word.split(/\s+/).map((part) => RegExp.escape(part)).join("[\\s._-]*");
    return new RegExp(/^[\p{Script=Latin}\p{N}\P{L}]+$/u.test(word) ? `(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])` : pattern, "iu");
  });
}

// --- the files a visitor can open ----------------------------------------------------

/** Every file of public/, and of the built site. No other check opens one that is new here: a person looks at it, then adds it. */
const PUBLIC = ["_headers", "favicon.svg", "fonts/LICENSE-archivo", "fonts/LICENSE-site-ja", ...Object.keys(KNOWN).filter((path) => !path.startsWith("share/"))];
const PAGE = /^(?:404\.html|(?:(?:en|ja)\/(?:(?:prices|tools(?:\/(?:inflation|savings|invest|loan|takehome))?|reports(?:\/20\d\d-(?:0[1-9]|1[0-2]))?|about(?:\/how-built)?)\/)?)?index\.html)$/;
const isBuiltPart = (path: string): boolean => /^_astro\/[\w.-]+\.(?:css|js)$/.test(path);
const strangersIn = (files: string[], isSite: boolean, kinds: Kind[]): string[] =>
  (isSite ? files.filter((path) => !PUBLIC.includes(path) && !PAGE.test(path) && !isBuiltPart(path)) : files.filter((path) => path.startsWith("public/") && !PUBLIC.includes(path.slice("public/".length))))
    .map((path) => {
      const [first] = kindsIn("", path, kinds); // then the name is not said
      return `${first ? `a file ${isSite ? "of the built site" : "in public/"} whose name holds ${first[1]}` : path}: not on the list of files a visitor may open`;
    });

if (import.meta.main) {
  const dir = process.argv[2] ?? ".", wordsFile = process.env.PRIVATE_WORDS_FILE;
  try {
    const words = wordsFile ? readWords(wordsFile) : [];
    const kinds = kindsWith(words), files = filesOf(dir, kinds);
    if (words.length === 0) console.log("scan-tree: names were not searched for, as PRIVATE_WORDS_FILE is not set");
    report("scan-tree", [...scanTree(dir, words), ...strangersIn(files, dir !== ".", kinds)], files.length, "files");
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException; // an error of the system names the path, so only its code is said
    console.error(`scan-tree: ${code ? `something in the folder cannot be read (${code})` : message}`);
    process.exitCode = 1;
  }
}
