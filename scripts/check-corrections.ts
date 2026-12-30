// data/corrections.json only grows: every version of it that was ever committed must still stand, unchanged, at the
// beginning of today's list. Run by the job that builds, before anything is deployed; needs the whole history.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { isMap, report } from "./report.ts";

const FILE = "data/corrections.json";
export type Git = (...args: string[]) => string;
const git: Git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 50_000_000 });

function entriesOf(text: string): unknown[] | null {
  try { const file: unknown = JSON.parse(text); return isMap(file) && Array.isArray(file.corrections) ? file.corrections : null; } catch { return null; }
}
export function checkCorrections(today: string, ask: Git = git): string[] {
  const now = entriesOf(today);
  if (now === null) return [`${FILE}: holds no list of corrections`];
  if (ask("rev-parse", "--is-shallow-repository").trim() !== "false") return ["the history is not all here: the checkout needs fetch-depth: 0"];
  // Added or changed, not deleted: a commit without the file has no version to read, and the ones before it still count.
  const commits = ask("log", "--full-history", "--diff-filter=d", "--format=%H", "--", FILE).split("\n").filter(Boolean);
  if (commits.length === 0) return [`${FILE}: was never committed`];
  return commits.flatMap((commit) => {
    const then = entriesOf(ask("show", `${commit}:${FILE}`)), at = `${FILE}, as committed in ${commit.slice(0, 7)}`;
    if (then === null) return [`${at}: holds no list of corrections`];
    const lost = then.findIndex((entry, i) => !isDeepStrictEqual(entry, now[i]));
    return lost < 0 ? [] : [`${at}: its entry ${lost + 1} of ${then.length} is gone or changed`];
  });
}

if (import.meta.main) { const today = readFileSync(FILE, "utf8"); report("check-corrections", checkCorrections(today), entriesOf(today)?.length ?? 0, "correction(s)"); }
