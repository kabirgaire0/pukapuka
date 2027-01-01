// What a workflow of this repository may do. The machine at GitHub holds a token that can write to the
// repository, and it runs other people's packages. So whatever is not named here is refused: a new key,
// trigger, action, machine or permission is an error until a person adds it to these lists.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { parse } from "yaml";
import { isMap, report } from "./report.ts";

const WORKFLOW_KEYS = ["name", "on", "permissions", "concurrency", "jobs"];
const JOB_KEYS = ["needs", "if", "runs-on", "timeout-minutes", "permissions", "outputs", "steps"];
const STEP_KEYS = ["id", "if", "uses", "with", "env", "run"];
const TRIGGERS = ["schedule", "workflow_dispatch", "push", "pull_request"];
/** The actions, each with the inputs it may be given. */
const ACTIONS: Record<string, string[]> = { "actions/checkout": ["ref", "persist-credentials", "fetch-depth"], "actions/setup-node": ["node-version-file", "package-manager-cache"], "actions/upload-artifact": ["name", "path", "if-no-files-found", "retention-days"], "actions/download-artifact": ["name", "path"] };
const VARIABLES = ["CHANGED", "DEPLOY_TO", "SITE_ADDRESS", "LIVE_ADDRESS"];
const NOT_FOR_PULL_REQUESTS = "github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'";
const AFTER_THE_DATA = "always() && (needs.data.result == 'success' || needs.data.result == 'skipped')";
const AFTER_THE_DEPLOY = "!cancelled() && needs.deploy.result == 'success'";
/** A step may be left out only by the switch of scripts/deploy-gate.ts. */
const SENT = "steps.gate.outputs.to != ''";
/** The secrets, the job's own token, and the whole `github` object, which holds that token. GitHub reads names in capitals too. */
const TOKENS = /\bsecrets\b|\bgithub\s*(?:\.\s*token\b|\[|\))/i;
/** Every expression that may stand in a workflow, letter for letter. */
const OWN_GROUP = "github.event_name == 'pull_request' && github.ref || 'main'";
const EXPRESSIONS = [OWN_GROUP, "steps.run.outputs.changed", "steps.push.outputs.sha", "needs.data.outputs.sha || github.sha",
  "vars.DEPLOY_TO", "vars.SITE_ADDRESS", "steps.gate.outputs.to", "steps.gate.outputs.address", "steps.gate.outputs.live", "needs.build.outputs.to", "needs.build.outputs.live"];
/** Runs wait for each other, for one stopped halfway may have pushed; a pull request has a group of its own and pushes no daily run aside. */
const CONCURRENCY = { group: `daily-\${{ ${OWN_GROUP} }}`, "cancel-in-progress": false };
/** What only watches has a group of its own, or it would push a waiting daily run aside. A workflow that may write never gets one. */
const WATCHERS = ["watch", "weekly"].map((group) => ({ group, "cancel-in-progress": false }));

/** All that a job with the right to write may do, letter for letter: it installs nothing and runs our own code only. */
const BOT = ["41898282+github-actions[bot]", "users.noreply.github.com"].join("@");
const WRITER_STEPS = [
  { uses: "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1" },
  { uses: "actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce", with: { "node-version-file": ".node-version", "package-manager-cache": false } },
  { run: "npm test" },
  { id: "run", run: "node pipeline/run.ts" },
  {
    id: "push",
    env: { CHANGED: "${{ steps.run.outputs.changed }}" },
    run: `if [ "$CHANGED" = "true" ]; then
  git config user.name "github-actions[bot]"
  git config user.email "${BOT}"
  git add data
  git commit -m "data: $(date -u +%Y-%m-%d)"
  git push
elif [ "$CHANGED" != "false" ]; then
  echo "run.ts did not say whether the figures changed" >&2
  exit 1
fi
sha=$(git rev-parse HEAD)
echo "sha=$sha" >> "$GITHUB_OUTPUT"
`,
  },
];

/** The one job that holds the token to the site, letter for letter: it takes the build that passed, installs nothing and
 *  runs one program of ours. No other job may name a secret or an environment. */
const DEPLOY_JOB = {
  needs: "build",
  if: "!cancelled() && needs.build.result == 'success' && needs.build.outputs.to != ''",
  "runs-on": "ubuntu-24.04",
  "timeout-minutes": 10,
  environment: "site",
  permissions: { contents: "read" },
  steps: [
    { uses: "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1", with: { "persist-credentials": false } },
    { uses: "actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce", with: { "node-version-file": ".node-version", "package-manager-cache": false } },
    { uses: "actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333", with: { name: "site", path: "dist" } },
    {
      run: "node scripts/deploy.ts dist",
      env: { DEPLOY_TO: "${{ needs.build.outputs.to }}", CLOUDFLARE_API_TOKEN: "${{ secrets.CLOUDFLARE_API_TOKEN }}", CLOUDFLARE_ACCOUNT_ID: "${{ secrets.CLOUDFLARE_ACCOUNT_ID }}" },
    },
  ],
};
const ADDRESS = { SITE_ADDRESS: "${{ steps.gate.outputs.address }}" };
/** The job whose files are sent, letter for letter too. Whatever could stand between a check and the hand-over, or name
 *  another way out, would send what nobody checked. */
const BUILD_JOB = {
  needs: "data",
  if: AFTER_THE_DATA,
  "runs-on": "ubuntu-24.04",
  permissions: { contents: "read" },
  outputs: { to: "${{ steps.gate.outputs.to }}", live: "${{ steps.gate.outputs.live }}" },
  steps: [
    { uses: "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1", with: { ref: "${{ needs.data.outputs.sha || github.sha }}", "persist-credentials": false, "fetch-depth": 0 } },
    { uses: "actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce", with: { "node-version-file": ".node-version", "package-manager-cache": false } },
    { run: "node scripts/check-corrections.ts" },
    { id: "gate", env: { DEPLOY_TO: "${{ vars.DEPLOY_TO }}", SITE_ADDRESS: "${{ vars.SITE_ADDRESS }}" }, run: "node scripts/deploy-gate.ts" },
    ...["npm ci", "npm test", "npm run test:site", "npm run typecheck", "npm run check"].map((run) => ({ run })),
    { if: SENT, env: { DEPLOY_TO: "${{ steps.gate.outputs.to }}", ...ADDRESS }, run: "node scripts/check-release.ts" },
    ...["npm run build", "node scripts/scan-tree.ts dist", "node scripts/check-links.ts dist", "npm run test:dist"].map((run) => ({ run, env: ADDRESS })),
    { uses: "actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9", if: SENT, with: { name: "site", path: "dist", "if-no-files-found": "error", "retention-days": 1 } },
  ],
};
const checkSending = ({ deploy, build }: Record<string, unknown>): string[] => [
  ...(isDeepStrictEqual(deploy, DEPLOY_JOB) ? [] : ["deploy: holds the token, so it must be exactly DEPLOY_JOB of this script, which installs nothing"]),
  ...(isDeepStrictEqual(build, BUILD_JOB) ? [] : ["build: its files are sent out, so it must be exactly BUILD_JOB of this script, with every check and nothing between"]),
];

const unknownKeys = (at: string, map: Record<string, unknown>, known: string[]): string[] =>
  Object.keys(map).filter((key) => !known.includes(key)).map((key) => `${at}: the key ${key} is not allowed`);

const textsIn = (value: unknown): string[] =>
  typeof value === "string" ? [value] : typeof value === "object" && value !== null ? Object.entries(value).flatMap(([key, inner]) => [key, ...textsIn(inner)]) : [];

function checkExpressions(file: unknown): string[] {
  const found = textsIn(file).flatMap((text) => text.split("${{").slice(1).map((rest) => (rest.includes("}}") ? rest.slice(0, rest.indexOf("}}")).trim() : "one that never ends")));
  return found.filter((one) => !EXPRESSIONS.includes(one)).map((one) => `workflow: the expression ${JSON.stringify(one)} is not allowed`);
}

export function checkWorkflow(text: string): string[] {
  let file: unknown;
  try {
    file = parse(text);
  } catch {
    file = null;
  }
  if (!isMap(file)) return ["workflow: is not YAML, or holds no keys"];
  const writes = isMap(file.jobs) && Object.values(file.jobs).some((job) => isMap(job) && isMap(job.permissions) && job.permissions.contents === "write");
  const out = [...unknownKeys("workflow", file, WORKFLOW_KEYS), ...checkTriggers(file.on, writes)];
  if (!isMap(file.permissions) || Object.keys(file.permissions).length > 0) out.push("workflow: permissions must be {}: each job lists its own");
  const all = isMap(file.jobs) ? file.jobs : {}, sends = Object.hasOwn(all, "deploy");
  if (sends) out.push(...checkSending(all));
  const { deploy, ...others } = all, rest = { ...file, jobs: isDeepStrictEqual(deploy, DEPLOY_JOB) ? others : all }; // that job is read as a whole
  if (TOKENS.test(JSON.stringify(rest))) out.push("workflow: hands over a secret or a token; only DEPLOY_JOB of this script may hold one");
  out.push(...checkExpressions(rest));
  if (!isDeepStrictEqual(file.concurrency, CONCURRENCY) && (writes || !WATCHERS.some((one) => isDeepStrictEqual(file.concurrency, one)))) out.push("workflow: concurrency must be the group and the false of CONCURRENCY in this script");
  const jobs = Object.entries(rest.jobs);
  if (Object.keys(all).length === 0) out.push("workflow: holds no job");
  return [...out, ...jobs.flatMap(([name, job]) => checkJob(name, job))];
}

/** Once a day; a second time only for a workflow that writes, and once a week only for one that reads. */
function checkTriggers(on: unknown, writes: boolean): string[] {
  const names = isMap(on) ? Object.keys(on) : [on].flat().filter((name) => typeof name === "string");
  if (names.length === 0) return ["workflow: names no trigger"];
  const out = names.filter((name) => !TRIGGERS.includes(name)).map((name) => `workflow: ${name} is not an allowed trigger`);
  if (names.includes("schedule")) {
    const times = isMap(on) ? [on.schedule].flat() : [];
    const crons = times.map((time) => (isMap(time) ? String(time.cron) : ""));
    const good = crons.length >= 1 && crons.length <= (writes ? 2 : 1) && new Set(crons).size === crons.length
      && crons.every((cron) => /^([1-9]|[1-5]\d) (1?\d|2[0-3]) \* \* (\*|[0-6])$/.test(cron) && (!writes || cron.endsWith("*")));
    if (!good) out.push("workflow: a schedule must be once a day (or twice, if a job may write; or once a week, if none may), each at one minute from 1 to 59, never minute 0");
  }
  return out;
}

function checkJob(name: string, job: unknown): string[] {
  if (!isMap(job)) return [`${name}: holds no keys`];
  const out = unknownKeys(name, job, JOB_KEYS);
  const { permissions, steps } = job;
  const listed = isMap(permissions) && Object.entries(permissions).every(([scope, right]) => scope === "contents" && (right === "read" || right === "write"));
  if (!listed) out.push(`${name}: permissions must be listed one by one, and only contents may be asked for`);
  const mayWrite = isMap(permissions) && permissions.contents === "write";
  if (mayWrite && job.if !== NOT_FOR_PULL_REQUESTS) out.push(`${name}: may write to the repository, so it runs on schedule or by hand only`);
  if (job.if !== undefined && job.if !== NOT_FOR_PULL_REQUESTS && job.if !== AFTER_THE_DATA && job.if !== AFTER_THE_DEPLOY) out.push(`${name}: this if is not allowed`);
  const machine = job["runs-on"];
  if (typeof machine !== "string" || !/^ubuntu-\d\d\.\d\d$/.test(machine)) out.push(`${name}: runs-on must name a machine of GitHub's by its version, such as ubuntu-24.04`);
  const minutes = job["timeout-minutes"];
  if ((mayWrite || minutes !== undefined) && !(Number.isInteger(minutes) && Number(minutes) >= 10 && Number(minutes) <= 30)) out.push(`${name}: timeout-minutes must be a whole number from 10 to 30; a job that may write needs one`);
  if (!Array.isArray(steps) || steps.length === 0) return [...out, `${name}: holds no step`];
  if (mayWrite && !isDeepStrictEqual(steps, WRITER_STEPS)) out.push(`${name}: may write to the repository, so its steps must be exactly WRITER_STEPS of this script, which install nothing`);
  return [...out, ...steps.flatMap((step, i) => checkStep(`${name}: step ${i + 1}`, step, mayWrite, name === "build"))];
}

function checkStep(at: string, step: unknown, mayWrite: boolean, isBuild: boolean): string[] {
  if (!isMap(step)) return [`${at}: holds no keys`];
  const out = unknownKeys(at, step, STEP_KEYS);
  const { uses, run } = step;
  if (step.if !== undefined && step.if !== SENT) out.push(`${at}: this if is not allowed`);
  if ((typeof uses === "string") === (typeof run === "string")) return [...out, `${at}: must hold either uses or run, as text`];
  if (typeof uses === "string") {
    const [action = "", version = ""] = uses.split("@");
    const inputs = Object.hasOwn(ACTIONS, action) ? ACTIONS[action]! : null;
    if (inputs === null) out.push(`${at}: ${action} is not allowed`);
    else if (!/^[0-9a-f]{40}$/.test(version)) out.push(`${at}: ${action} must be pinned to a 40-character commit, not to a tag`);
    out.push(...unknownKeys(`${at}: with`, isMap(step.with) ? step.with : {}, inputs ?? []));
    if (action === "actions/upload-artifact" && !isBuild) out.push(`${at}: only the job build may hand over files, and it is held to BUILD_JOB`);
    const forgetsToken = isMap(step.with) && step.with["persist-credentials"] === false;
    if (action === "actions/checkout" && !mayWrite && !forgetsToken) out.push(`${at}: persist-credentials must be false in a job that only reads`);
  }
  out.push(...unknownKeys(`${at}: env`, isMap(step.env) ? step.env : {}, VARIABLES));
  if (typeof run === "string" && run.includes("${{")) out.push(`${at}: an expression inside run; hand the value over in env`);
  return out;
}

const workflowsIn = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir) : []).filter((name) => /\.ya?ml$/.test(name));

/** Every workflow of a folder; a folder without one is a finding, for then nothing was checked. */
export function checkWorkflows(dir: string): string[] {
  const names = workflowsIn(dir);
  if (names.length === 0) return [`${dir}: holds no workflow`];
  return names.flatMap((name) => checkWorkflow(readFileSync(join(dir, name), "utf8")).map((finding) => `${name}: ${finding}`));
}

if (import.meta.main) report("check-workflows", checkWorkflows(".github/workflows"), workflowsIn(".github/workflows").length, "workflow(s)");
