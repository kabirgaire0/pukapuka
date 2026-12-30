// No raw HTML in the site's source. Each of these puts text into a page unescaped, or runs text as code.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { report } from "./report.ts";

/** The events of HTML, without their "on". A property such as `once` or `only` is none. */
const EVENTS = "abort|after(?:print|toggle)|animation\\w+|auxclick|before\\w+|blur|cancel|canplay\\w*|change|click|close|command|contextmenu|copy|cuechange|cut|dblclick|drag\\w*|drop|durationchange|emptied|ended|error|focus\\w*|formdata|fullscreen\\w+|gotpointercapture|hashchange|input|invalid|key(?:down|press|up)|languagechange|load\\w*|lostpointercapture|message\\w*|mouse\\w+|offline|online|page\\w+|paste|pause|play\\w*|pointer\\w+|popstate|progress|ratechange|rejectionhandled|reset|resize|scroll\\w*|securitypolicyviolation|seek\\w+|select\\w*|slotchange|stalled|storage|submit|suspend|timeupdate|toggle|touch\\w+|transition\\w+|unhandledrejection|unload|volumechange|waiting|webkit\\w+|wheel";
const SINKS: [name: string, pattern: RegExp][] = [
  ["set:html", /set:html/],
  ["{@html}", /\{@html/],
  ["innerHTML", /innerHTML/i],
  ["outerHTML", /outerHTML/i],
  ["insertAdjacentHTML", /insertAdjacentHTML/],
  ["setHTMLUnsafe", /setHTMLUnsafe/],
  ["createContextualFragment", /createContextualFragment/],
  ["document.write", /document\s*(?:\.\s*|\[\s*["'`])write/],
  ["srcdoc", /\bsrcdoc\b/i],
  ["eval", /\beval\b/],
  ["Function()", /\bFunction\s*\(/],
  ["unescapeHTML", /unescapeHTML/],
  ["a timer that runs text", /\bset(?:Timeout|Interval)\s*\(\s*["'`]/],
  ["a javascript: link", /javascript:/i],
  ["an on…= attribute", new RegExp(`(?<=[\\s"'])on(?:${EVENTS})=(?!=)`, "i")],
  // Astro bundles a bare <script>; with any attribute it writes the script into the page as it stands.
  ["a <script> with attributes", /<script\s+[^>\s]/i],
];

const entriesIn = (dir: string) =>
  (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }) : []).filter((entry) => !entry.isDirectory());

/** The findings, each with its file, its line and the name of the sink. */
export function checkSource(dir: string): string[] {
  const entries = entriesIn(dir);
  if (entries.length === 0) return [`${dir}: holds no file`];
  return entries.flatMap((entry) => {
    const full = join(entry.parentPath, entry.name);
    const path = relative(dir, full);
    if (!entry.isFile()) return [`${path}: is a link; this check reads files only`];
    return readFileSync(full, "utf8").split("\n").flatMap((line, i) =>
      SINKS.filter(([, pattern]) => pattern.test(line)).map(([name]) => `${path}:${i + 1}: ${name}`));
  });
}

if (import.meta.main) report("check-source", checkSource("src"), entriesIn("src").length, "file(s)");
