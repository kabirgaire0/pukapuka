// An alert, a job that fails on purpose so that GitHub sends its mail: .github/workflows/watch.yml.
//   node scripts/watch.ts runs    no scheduled run of daily.yml went well in the last 24 hours, or an office whose
//                                 refusal does not stop the run has given no answer for more than a week
// What this cannot see: GitHub itself standing still, or all schedules switched off (it does that to a public
// repository after 60 days without activity: see "Dates to keep" in pipeline/README.md).
import { readFileSync } from "node:fs";
import { USER_AGENT } from "../pipeline/http.ts";
import { isMap, report } from "./report.ts";

/** One missed run is no alert, for the day's other one makes up for it; a day without any is. */
const MOST_HOURS = 24;

/** `repository` is "owner/name", as GitHub gives it to every job. A public one is read without a token. */
export async function runAlerts(repository: string | undefined, now: Date, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  if (!/^[\w-]+\/(?!\.+$)[\w.-]+$/.test(repository ?? "")) return ["GITHUB_REPOSITORY must be owner/name"];
  let runs: unknown;
  try {
    const response = await fetchImpl(`https://api.github.com/repos/${repository}/actions/workflows/daily.yml/runs?branch=main&event=schedule&status=success&per_page=1`,
      { headers: { "user-agent": USER_AGENT, accept: "application/vnd.github+json" }, redirect: "error", signal: AbortSignal.timeout(30_000) });
    if (response.status !== 200) return [`GitHub did not say when the daily job last ran: HTTP ${response.status}`];
    const body: unknown = await response.json();
    runs = isMap(body) ? body.workflow_runs : undefined;
  } catch (error) { return [`GitHub did not say when the daily job last ran: ${error instanceof Error ? error.message : String(error)}`]; }
  if (!Array.isArray(runs)) return ["GitHub did not say when the daily job last ran: its answer holds no list of runs"];
  const hours = runs.filter(isMap).filter((run) => run.event === "schedule" && run.conclusion === "success").map((run) => (now.getTime() - Date.parse(String(run.created_at))) / 3_600_000).filter((age) => age >= 0);
  if (hours.length === 0) return ["no scheduled run of the daily job has gone well yet"];
  const newest = Math.min(...hours);
  return newest > MOST_HOURS ? [`the last scheduled run that went well is ${Math.floor(newest)} hours old, more than ${MOST_HOURS}`] : [];
}

const MOST_DAYS = 7;
/** Of data/build.json: the run goes on without such an office and only prints a warning, which sends nobody a mail. */
export function silentOffices(build: unknown, now: Date): string[] {
  const list = isMap(build) ? build.no_answer : undefined;
  if (!Array.isArray(list)) return ["data/build.json does not say which offices gave no answer"];
  return list.flatMap((one) => {
    const since = isMap(one) && typeof one.source === "string" ? Date.parse(String(one.since)) : NaN;
    if (Number.isNaN(since)) return ["data/build.json names an office without an answer, but not which or since when"];
    return (now.getTime() - since) / 86_400_000 >= MOST_DAYS + 1 ? [`${one.source} has given no answer since ${one.since}: its figures stand still`] : [];
  });
}

if (import.meta.main) {
  const what = process.argv[2];
  if (what === "runs") report("watch", [...(await runAlerts(process.env.GITHUB_REPOSITORY, new Date())), ...silentOffices(JSON.parse(readFileSync("data/build.json", "utf8")), new Date())], 1, "job");
  else report("watch", ["say what to watch: runs"], 0, "");
}
