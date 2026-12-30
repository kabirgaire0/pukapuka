// Nothing is released while something is unread: a provider's terms, under licence or credit in the registry, or the
// page behind one of our own sentences, under notes there or in src/lib/unread.ts. Nor while the page how-built keeps
// quiet about who did the work, or while the site has no address. A person has to read it first. Run by the job that
// deploys, not by `npm run check`, so that the everyday build stays green.
import { readFileSync } from "node:fs";
import { HOW_BUILT, SIZES } from "../src/about/how-built.ts";
import { SITE_ADDRESS } from "../src/lib/site.ts";
import { UNREAD } from "../src/lib/unread.ts";
import { isMap, report } from "./report.ts";

const rowsOf = (registry: unknown): unknown[] => (isMap(registry) && Array.isArray(registry.series) ? registry.series : []);

const isDay = (day: unknown): boolean => typeof day === "string" && /^\d{4}-\d\d-\d\d$/.test(day) && new Date(`${day}T00:00:00Z`).toJSON()?.slice(0, 10) === day;
/** The US office's terms page refuses programs, so only the site's owner can settle it: by reading it, or by accepting that
    nobody has. One of these two sentences, with its day, must stand under licence in each series that comes from there. */
const SETTLED = /Terms of the data service: (?:read by the site's owner on (\S+)\.|unread; the site's owner accepted on (\S+) to go out without that\.)/;

export function checkRelease(registry: unknown): string[] {
  const rows = rowsOf(registry);
  if (rows.length === 0) return ["the registry holds no series"];
  return rows.flatMap((row, i) => ["licence", "credit", "notes"].flatMap((key) => {
    const at = `${isMap(row) ? row.id : `series[${i}]`}: ${key}`;
    const words = isMap(row) ? row[key] : undefined;
    if (key === "notes") return typeof words === "string" && /\bunread\b/i.test(words) ? [`${at}: says that something is unread`] : []; // may be empty
    if (typeof words !== "string" || words.trim() === "") return [`${at}: is missing`];
    if (key === "licence" && isMap(row) && String(row.route).includes("api.bls.gov")) {
      const [sentence, read, accepted] = SETTLED.exec(words) ?? [];
      if (sentence === undefined || !isDay(read ?? accepted)) return [`${at}: does not say on which day the site's owner read the terms of the data service, or accepted going out without that`];
      return /\bunread\b/i.test(words.replace(sentence, "")) ? [`${at}: says that something else is unread`] : [];
    }
    return /\bunread\b/i.test(words) ? [`${at}: says that the provider's terms are unread`] : [];
  }));
}

const isSigned = (reading: unknown): boolean =>
  isMap(reading) && typeof reading.by === "string" && reading.by.trim() !== "" && isDay(reading.on);
/** A page of the Japanese or the American government. */
const isOfficial = (page: unknown): boolean => typeof page === "string" && /^https:\/\/(?:[a-z0-9-]+\.)+(?:go\.jp|gov)\//.test(page);

/** Each entry must say that a person has read its page, that a session has (which one, when and on what official page),
    or that its sentence is left out. Any other word stops the release. */
export function checkUnread(entries: unknown): string[] {
  if (!Array.isArray(entries) || entries.length === 0) return ["UNREAD holds no entry"];
  return entries.flatMap((entry: unknown, i) => {
    const { id, state, reading, pages } = isMap(entry) ? entry : {}, at = typeof id === "string" ? id : `UNREAD[${i}]`;
    if (state === "read by a session") return isSigned(reading) && Array.isArray(pages) && pages.some(isOfficial) ? [] : [`${at}: was read by a session, but without its name, the day or an official page (src/lib/unread.ts)`];
    return state === "read" || state === "left out" ? [] : [`${at}: is neither read nor left out (src/lib/unread.ts)`];
  });
}

/** The page how-built must say who the author is and who did what, in every language: without that, a reader takes the
    work of AI sessions for people's. Each sentence that waits for the author must be written and switched on. */
export function checkAuthor(byLang: unknown): string[] {
  return ["en", "ja"].flatMap((lang) => {
    const parts: unknown = isMap(byLang) ? byLang[lang] : undefined, all: unknown[] = Array.isArray(parts) ? parts : [];
    return [["author", "the author's line"], ["who", '"Who did what"']].flatMap(([id, name]) => {
      const part = all.find((one) => isMap(one) && one.id === id), at = `how-built, ${lang}, ${name}`;
      const blocks: unknown[] = isMap(part) && Array.isArray(part.blocks) ? part.blocks : [];
      const mine = blocks.filter(isMap).filter(({ waits }) => waits === "author");
      if (mine.length === 0) return [`${at}: is missing`];
      return mine.flatMap(({ text, show }, i) => (show === true && typeof text === "string" && text.trim() !== "" ? []
        : [`${at}${mine.length > 1 ? `, sentence ${i + 1}` : ""}: is switched off or not written (src/about/how-built.ts)`]));
    });
  });
}

/** The page also says how heavy a first visit is: measured, not the zeros the page was written with. */
export const checkSizes = (sizes: unknown): string[] =>
  ["weight", "requests"].flatMap((key) => (isMap(sizes) && typeof sizes[key] === "number" && sizes[key] > 0 ? [] : [`how-built, ${key}: has not been measured (SIZES in src/about/how-built.ts)`]));

/** Shared links and search engines need the full address, without a path or a slash at the end. */
export const checkAddress = (address: unknown): string[] =>
  typeof address === "string" && /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(address) ? [] : ['SITE_ADDRESS: is not a full address such as "https://example.com" (src/lib/site.ts)'];

if (import.meta.main) {
  const trial = process.env.DEPLOY_TO === "trial"; // anybody with its address can open it, so it needs all but an address of its own
  const registry: unknown = JSON.parse(readFileSync("data/registry.json", "utf8"));
  report("check-release", [...checkRelease(registry), ...checkUnread(UNREAD), ...checkAuthor(HOW_BUILT), ...checkSizes(SIZES), ...(trial ? [] : checkAddress(SITE_ADDRESS))], rowsOf(registry).length, "series");
}
