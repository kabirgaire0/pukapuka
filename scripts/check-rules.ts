// The rates and deductions behind the take-home tool hold until a day (src/tools/). From thirty days before the first
// of those days this fails, once a week, and GitHub sends its mail: .github/workflows/weekly.yml. A person then reads
// the office's page and enters the new rule with its own last day.
import { TOOLS } from "../src/tools/list.ts";
import { RULES } from "../src/tools/takehome-rules.ts";
import { isMap, report } from "./report.ts";

const DAYS = 30, DAY = 86_400_000;
const dayOf = (text: unknown): number | null => { const at = typeof text === "string" && /^\d{4}-\d\d-\d\d$/.test(text) ? Date.parse(`${text}T00:00:00Z`) : NaN; return Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== text ? null : at; };

/** `today` as "2027-01-29", by Japan's calendar. */
export function checkRules(rules: unknown, today: string): string[] {
  if (!Array.isArray(rules) || rules.length === 0) return ["the list of rules is empty or is no list"];
  return rules.flatMap((rule: unknown, i) => {
    const { id, until, page } = isMap(rule) ? rule : {}, end = dayOf(until);
    if (!id || !page || end === null) return [`rule ${i + 1}: lacks its name, its page or its last day`];
    const left = Math.round((end - dayOf(today)!) / DAY);
    if (left < 0) return [`${id}: has run out on ${until}, and the site still uses it; the new rule should be on ${page}`];
    return left <= DAYS ? [`${id}: holds until ${until}, ${left} days more; look for the new rule on ${page}`] : [];
  });
}

if (import.meta.main) {
  const on = (TOOLS as readonly string[]).includes("takehome"); // switched off, the tool tells nobody anything
  report("check-rules", on ? checkRules(RULES, new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)) : [], on ? RULES.length : 0, "rule(s)");
}
