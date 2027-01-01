// The guards: what may not stand in the source, the workflow, the lockfile or the tree (plan, task T6).
// Strings that look like a credential, an address or a home folder are put together from parts,
// so that this file passes the scan it tests.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, globSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { deflateRawSync } from "node:zlib";
import { parse } from "yaml";
import { checkLockfile } from "../../scripts/check-lockfile.ts";
import { checkAddress, checkAuthor, checkRelease, checkSizes, checkUnread } from "../../scripts/check-release.ts";
import { checkSource } from "../../scripts/check-source.ts";
import { checkWorkflow, checkWorkflows } from "../../scripts/check-workflows.ts";
import { scanTree } from "../../scripts/scan-tree.ts";
import { HOW_BUILT, SIZES } from "../../src/about/how-built.ts";
import { SITE_ADDRESS } from "../../src/lib/site.ts";
import { UNREAD } from "../../src/lib/unread.ts";

const made: string[] = [];
after(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });
/** A temporary folder that holds these files. */
function tree(files: Record<string, string | Uint8Array>): string {
  const dir = mkdtempSync(join(tmpdir(), "guards-"));
  made.push(dir);
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); }
  return dir;
}
const withFile = (text: string) => tree({ "page.astro": text });
const picture = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 1, 2, 3]); // the first bytes of a PNG

const hex = "0123456789abcdef";
const sha = hex.repeat(3).slice(0, 40), checksum = hex.repeat(4);
const address = ["someone", "example.com"].join("@"), bot = ["41898282+github-actions[bot]", "users.noreply.github.com"].join("@");

// ---- The workflow
/** The daily workflow with one time only, so that a test can put others in its place. */
const good = readFileSync(".github/workflows/daily.yml", "utf8").replace(/ {4}- cron: "37 3 .*\n/, "");
test("our workflow passes", () => assert.deepEqual(checkWorkflow(good), []));
test("a tag is not a pin", () => assert.match(checkWorkflow(good.replace(/actions\/checkout@[0-9a-f]{40}/, "actions/checkout@v6")).join(), /40-character/));
test("only GitHub's own actions", () => assert.match(checkWorkflow(good.replace(/actions\/setup-node@[0-9a-f]{40}/, `someone/setup@${sha}`)).join(), /someone\/setup.*not allowed/));
test("no other trigger", () => assert.match(checkWorkflow(good.replace("  pull_request:", "  pull_request_target:")).join(), /pull_request_target.*trigger/));
test("every job states its permissions", () => assert.match(checkWorkflow(good.replace("    permissions:\n      contents: read\n", "")).join(), /build.*permissions/));
test("permissions are listed one by one", () => {
  assert.match(checkWorkflow(good.replace("    permissions:\n      contents: read\n", "    permissions: write-all\n")).join(), /build.*permissions/);
  assert.match(checkWorkflow(good.replace("permissions: {}", "permissions: write-all")).join(), /workflow.*permissions/);
});
test("a job that may write to the repository installs nothing", () => assert.match(checkWorkflow(good.replace("- run: npm test", "- run: npm ci")).join(), /data.*write.*install/));
test("no expression inside a script", () => assert.match(checkWorkflow(good.replace("- run: npm ci", "- run: echo ${{ github.head_ref }}")).join(), /build.*expression.*run/));
test("never minute 0", () => { for (const minute of ["0", "*", "*/15", "0,30"]) assert.match(checkWorkflow(good.replace('"17 21 * * *"', `"${minute} 21 * * *"`)).join(), /minute 0/, minute); });
test("text that is no workflow fails", () => { for (const bad of ["", "a: [", "on: push", "on: push\njobs: 1"]) assert.notDeepEqual(checkWorkflow(bad), [], bad); });
// Beside the ones above: each of these is a way past a checker that looks in one place only.
const secondJob = good.indexOf("  build:");
const inBuild = (from: string | RegExp, to: string) => good.slice(0, secondJob) + good.slice(secondJob).replace(from, to);
test("every job is looked at, not the first alone", () => {
  assert.match(checkWorkflow(inBuild(/actions\/checkout@[0-9a-f]{40}/, "actions/checkout@v7")).join(), /build.*40-character/);
  assert.match(checkWorkflow(inBuild("- run: npm run build", "- uses: someone/deploy@main")).join(), /build.*someone\/deploy.*not allowed/);
});
test("a trigger written as a word or in a list is read too", () => { for (const on of ["on: pull_request_target", "on: [push, pull_request_target]"]) assert.match(checkWorkflow(good.replace(/^on:\n(?: .*\n)+/m, `${on}\n`)).join(), /pull_request_target.*trigger/, on); });
test("a key the checker does not know is refused, wherever it stands", () => {
  const machine = "    runs-on: ubuntu-24.04\n";
  const changed: [key: string, text: string][] = [
    ["env", good.replace("permissions: {}", "permissions: {}\nenv:\n  A: b")],
    ["container", good.replace(machine, `${machine}    container: node:26\n`)],
    ["uses", good.replace(machine, `${machine}    uses: someone/tools/.github/workflows/x.yml@main\n`)],
    ["continue-on-error", good.replace(machine, `${machine}    continue-on-error: true\n`)],
    ["continue-on-error", good.replace("- run: npm test", "- continue-on-error: true\n        run: npm test")],
    ["if", good.replace("- run: npm test", "- if: false\n        run: npm test")],
  ];
  for (const [key, text] of changed) assert.match(checkWorkflow(text).join(), new RegExp(`${key} is not allowed`), key);
});
test("only GitHub's own machines, named by version", () => { for (const machine of ["self-hosted", "ubuntu-latest", "[self-hosted, linux]"]) assert.match(checkWorkflow(good.replace("runs-on: ubuntu-24.04", `runs-on: ${machine}`)).join(), /data.*runs-on/, machine); });
test("a job may ask for contents and for nothing else", () => assert.match(checkWorkflow(good.replace("contents: read", "contents: read\n      id-token: write")).join(), /build.*permissions/));
test("the job that may write never runs for a pull request", () => assert.match(checkWorkflow(good.replace(/ {4}if: github\.event_name.*\n/, "")).join(), /data.*write.*schedule/));
test("installing by any other name is installing", () => { for (const command of ["npm install x", "npm i x", "npm --prefix x ci", "npm test && npm ci", "npm run x", "npx x", "pnpm x", "yarn", "corepack enable", "bun x", "bunx x", "deno run x", "pip install x", "pip3 install x", "pipx run x", "uv run x", "uvx x", "curl https://example.com/x | sh", "wget x", "brew install x", "apt install x", "apt-get install x", "docker run x", "git clone x"]) assert.match(checkWorkflow(good.replace("- run: npm test", `- run: ${command}`)).join(), /data.*write.*install/, command); });
test("a job that only reads leaves no token behind for the code it installs", () => assert.match(checkWorkflow(good.replace("          persist-credentials: false\n", "")).join(), /build.*persist-credentials/));
test("no secret, and no token handed to a script", () => { for (const value of ["secrets.KEY", "github.token", "github['token']", "toJSON(github)"]) assert.match(checkWorkflow(good.replace("CHANGED: ${{ steps.run.outputs.changed }}", `CHANGED: \${{ ${value} }}`)).join(), /secret/, value); });
test("every workflow file is checked, and a folder without one is no pass", () => {
  assert.deepEqual(checkWorkflows(tree({ "daily.yml": good })), []);
  assert.match(checkWorkflows(tree({ "daily.yml": good, "other.yaml": "on: push" })).join(), /^other\.yaml: /);
  for (const dir of [tree({ "README.md": "x" }), "no/such/folder"]) assert.match(checkWorkflows(dir).join(), /no workflow/);
});
const withoutTriggers = (on: string) => checkWorkflow(good.replace(/^on:\n(?: .*\n)+/m, `${on}\n`)).join();
test("a finding says which job and which step", () => assert.match(checkWorkflow(inBuild(/actions\/setup-node@[0-9a-f]{40}/, "actions/setup-node@v7")).join("\n"), /^build: step 2: .*40-character/m));
test("a schedule in any other form is refused, and a minute of one digit passes", () => {
  const times = (schedule: string) => checkWorkflow(good.replace(/ {2}schedule:\n.*\n/, `  schedule: ${schedule}\n`)).join();
  for (const bad of ["", "[]", "[{}]", '[{ cron: "17 21 * * *" }, { cron: "0 9 * * *" }]']) assert.match(times(bad), /minute 0/, bad);
  assert.match(withoutTriggers("on: schedule"), /minute 0/);
  assert.equal(times('[{ cron: "7 21 * * *" }]'), "");
  assert.equal(times('[{ cron: "17 21 * * *" }, { cron: "37 3 * * *" }]'), ""); // the job that writes may run twice a day
  for (const bad of ['[{ cron: "17 21 * * *" }, { cron: "17 21 * * *" }]', '[{ cron: "17 21 * * *" }, { cron: "37 3 * * 1" }]', '[{ cron: "17 21 * * *" }, { cron: "37 3 * * *" }, { cron: "47 9 * * *" }]']) assert.match(times(bad), /once a day/, bad);
});
test("a part that is missing or empty is a finding, no pass and no crash", () => {
  const head = good.slice(0, good.indexOf("jobs:"));
  const job = (steps: string) => checkWorkflow(`${head}jobs:\n  a:\n    runs-on: ubuntu-24.04\n    permissions: {}\n${steps}`).join();
  assert.match(withoutTriggers("on: {}"), /names no trigger/);
  assert.match(checkWorkflow(`${head}jobs: {}\n`).join(), /holds no job/);
  assert.match(checkWorkflow(`${head}jobs:\n  a:\n`).join(), /^a: holds no keys/);
  for (const steps of ["", "    steps: []\n", "    steps: 1\n"]) assert.match(job(steps), /^a: holds no step/, steps);
  assert.match(job("    steps:\n      -\n"), /^a: step 1: holds no keys/);
  for (const step of ["id: x", `uses: actions/setup-node@${sha}\n        run: npm test`]) assert.match(job(`    steps:\n      - ${step}\n`), /^a: step 1: .*either uses or run/, step);
});
// The review of 2026-12-30, findings 12, 13 and 15: each example got past the checker.
const handed = (value: string) => checkWorkflow(good.replace("CHANGED: ${{ steps.run.outputs.changed }}", `CHANGED: \${{ ${value} }}`)).join();
test("a secret in capitals is a secret", () => { for (const value of ["GITHUB.TOKEN", "SECRETS.KEY", "Secrets.KEY", "GitHub['token']"]) assert.match(handed(value), /secret/, value); });
test("only the expressions we use", () => {
  for (const value of ["join(github.*, ',')", "github.head_ref", "vars.X", "env.X", "steps.run.outputs.other"]) assert.match(handed(value), /expression/, value);
  assert.match(checkWorkflow(inBuild("- run: npm ci", "- id: ${{ github.head_ref\n        run: npm ci")).join(), /expression/); // never closed
  assert.match(checkWorkflow(inBuild(/if: always.*/, "if: always() && github.actor != 'x'")).join(), /build.*if/);
});
test("the job that may write has exactly the steps we read", () => {
  const checkout = /(actions\/checkout@[0-9a-f]{40}.*\n)/;
  const changed = {
    "another repository": good.replace(checkout, "$1        with:\n          repository: someone/else\n"),
    "a variable that loads code": good.replace("          CHANGED:", "          NODE_OPTIONS: --import=./x.js\n          CHANGED:"),
    "another commit of the action": good.replace(/actions\/checkout@[0-9a-f]{40}/, `actions/checkout@${sha}`),
    "a step more": good.replace("      - id: run\n", "      - run: echo hello\n      - id: run\n"),
    "a step less": good.replace("      - run: npm test\n", ""),
    ...Object.fromEntries(["node -e 'fetch(1)'", "python3 -c 1", "gh repo edit"].map((run) => [run, good.replace("- run: npm test", `- run: ${run}`)])),
    ...Object.fromEntries([["git push\n", "git push --force\n"], ["git add data", "git add -A"]].map(([from, to]) => [to, good.replace(from!, to!)])),
  };
  for (const [what, text] of Object.entries(changed)) { assert.notEqual(text, good, what); assert.match(checkWorkflow(text).join(), /data.*write.*exactly/, what); }
});
test("every job: only the inputs and variables we know", () => {
  assert.match(checkWorkflow(inBuild("          persist-credentials: false", "          persist-credentials: false\n          repository: someone/else")).join(), /build.*repository is not allowed/);
  assert.match(checkWorkflow(inBuild("node-version-file:", "registry-url: https://example.com\n          node-version-file:")).join(), /build.*registry-url is not allowed/);
  for (const name of ["NODE_OPTIONS", "PATH", "npm_config_ignore_scripts"]) assert.match(checkWorkflow(inBuild("- run: npm ci", `- env:\n          ${name}: x\n        run: npm ci`)).join(), new RegExp(`build.*${name} is not allowed`), name);
});
test("runs wait for each other and none is stopped halfway; a pull request has a group of its own", () => {
  for (const text of [good.replace("cancel-in-progress: false", "cancel-in-progress: true"), good.replace(/^concurrency:\n.*\n.*\n/m, ""), good.replace(/^ {2}group: .*$/m, "  group: daily")]) { assert.notEqual(text, good); assert.match(checkWorkflow(text).join(), /concurrency/); }
  assert.match(plan.concurrency.group, /github\.event_name == 'pull_request' && github\.ref/);
});
test("the watcher has a schedule and a group of its own, writes nothing, and has one alert", () => {
  const text = readFileSync(".github/workflows/watch.yml", "utf8"), watch = parse(text), last = (job: string) => watch.jobs[job].steps.at(-1).run;
  assert.deepEqual(checkWorkflow(text), []); assert.notEqual(watch.on.schedule[0].cron, plan.on.schedule[0].cron); assert.equal(watch.concurrency.group, "watch");
  assert.deepEqual(Object.keys(watch.jobs).map((job) => [job, last(job)]), [["runs", "node scripts/watch.ts runs"]]);
  for (const job of Object.values(watch.jobs) as Record<string, unknown>[]) { assert.deepEqual(job.permissions, { contents: "read" }); assert.equal(job.needs, undefined); }
  assert.match(checkWorkflow(good.replace(/^ {2}group: .*$/m, "  group: watch")).join(), /concurrency/); // the job that writes keeps its own
  assert.ok(runs("build").includes("node scripts/check-links.ts dist"));
});
test("the weekly job looks at the figures again and at other sites' links; no other workflow does", () => {
  const text = readFileSync(".github/workflows/weekly.yml", "utf8"), weekly = parse(text);
  assert.deepEqual(checkWorkflow(text), []); assert.match(weekly.on.schedule[0].cron, /^\d+ \d+ \* \* [0-6]$/); assert.equal(weekly.concurrency.group, "weekly");
  assert.deepEqual(Object.entries(weekly.jobs as Record<string, { steps: { run?: string }[] }>).map(([job, { steps }]) => [job, steps.at(-1)!.run]), [["figures", "node scripts/second-look.ts"], ["links", "node scripts/check-links.ts dist outside"], ["rules", "node scripts/check-rules.ts"]]);
  for (const job of Object.values(weekly.jobs) as Record<string, unknown>[]) { assert.deepEqual(job.permissions, { contents: "read" }); assert.equal(job.needs, undefined); }
  for (const name of readdirSync(".github/workflows").filter((name) => name !== "weekly.yml")) assert.doesNotMatch(readFileSync(`.github/workflows/${name}`, "utf8"), /second-look|dist outside/, name);
  assert.match(checkWorkflow(good.replace(/^ {2}group: .*$/m, "  group: weekly")).join(), /concurrency/);
  for (const cron of ["23 2 * * *", "23 2 * * 3"]) assert.deepEqual(checkWorkflow(text.replace("23 2 * * 3", cron)), [], cron);
  for (const cron of ["23 2 * * 1,3", "23 2 * * 7", "23 2 3 * *", "0 2 * * 3", "23 * * * 3"]) assert.match(checkWorkflow(text.replace("23 2 * * 3", cron)).join(), /once a/, cron);
});
test("the daily job runs before the day begins in Japan, and again after 08:30, when the prices come out; a watcher runs once", () => {
  const plan = parse(readFileSync(".github/workflows/daily.yml", "utf8")), inJapan = (plan.on.schedule as { cron: string }[]).map(({ cron }) => { const [minute, hour] = cron.split(" ").map(Number); return ((hour! + 9) % 24) * 60 + minute!; });
  assert.equal(inJapan.length, 2); assert.ok(inJapan[0]! < 8 * 60); assert.ok(inJapan[1]! >= 10 * 60 && inJapan[1]! <= 13 * 60);
  const watch = readFileSync(".github/workflows/watch.yml", "utf8"); assert.match(checkWorkflow(watch.replace(/( {4}- cron:.*\n)/, '$1    - cron: "7 1 * * *"\n')).join(), /once a day/);
});
test("the job that asks the offices has time for a week of new prices, but not for ever; two runs never overlap", () => {
  const plan = parse(readFileSync(".github/workflows/daily.yml", "utf8")); assert.equal(plan.jobs.data["timeout-minutes"], 15); // some two minutes with 59 requests, tried on 2026-12-31
  assert.equal(plan.concurrency["cancel-in-progress"], false); assert.match(plan.concurrency.group, /'main'/); // the second run waits for the first
  for (const bad of ["1", "9", "31", "360", "soon", "1.5"]) assert.match(checkWorkflow(good.replace("timeout-minutes: 15", `timeout-minutes: ${bad}`)).join(), /data: .*timeout-minutes/, bad);
  assert.match(checkWorkflow(good.replace(/ {4}timeout-minutes: 15.*\n/, "")).join(), /data: .*timeout-minutes/);
});
test("once a day, and nothing oftener or rarer", () => { for (const cron of ["17 * * * *", "17 */2 * * *", "17 9,21 * * *", "17 21 * * 1", "17 21 1 * *", "17 24 * * *"]) assert.match(checkWorkflow(good.replace("17 21 * * *", cron)).join(), /once a day/, cron); });
// What GitHub would run. Nobody sees a step that is missing: these say which must be there.
const plan = parse(good), runs = (job: string): string[] => plan.jobs[job].steps.flatMap((step: { run?: string }) => step.run ?? []);
test("the build runs every check, on a push and a pull request too, when the data job is skipped", () => {
  assert.deepEqual(Object.keys(plan.on).sort(), ["pull_request", "push", "schedule", "workflow_dispatch"]);
  assert.deepEqual(plan.on.push, { branches: ["main"] });
  assert.equal(plan.jobs.build.needs, "data");
  assert.equal(plan.jobs.build.if, "always() && (needs.data.result == 'success' || needs.data.result == 'skipped')");
  assert.deepEqual(runs("build"), ["node scripts/check-corrections.ts", "node scripts/deploy-gate.ts", "npm ci", "npm test", "npm run test:site", "npm run typecheck", "npm run check", "node scripts/check-release.ts", "npm run build", "node scripts/scan-tree.ts dist", "node scripts/check-links.ts dist", "npm run test:dist"]);
});
test("the site is built from the commit that the data job pushed", () => {
  assert.deepEqual(plan.jobs.data.outputs, { changed: "${{ steps.run.outputs.changed }}", sha: "${{ steps.push.outputs.sha }}" });
  assert.equal(plan.jobs.build.steps[0].with.ref, "${{ needs.data.outputs.sha || github.sha }}");
});
test("the data job tests our code before it runs it", () => assert.deepEqual(runs("data").slice(0, 2), ["npm test", "node pipeline/run.ts"]));
test("the push takes data/ and nothing else, only after a change, and says which commit to build", () => {
  const dir = tree({ "bin/git": '#!/bin/sh\necho "$@" >> calls\nif [ "$1" = rev-parse ]; then echo 1234abcd; fi\n' }); // stands in for git and writes down what it is asked
  chmodSync(join(dir, "bin/git"), 0o755);
  const push = (changed: string) => {
    for (const name of ["calls", "output"]) writeFileSync(join(dir, name), "");
    const run = spawnSync("bash", ["-e", "-c", runs("data")[2]!], { cwd: dir, encoding: "utf8", env: { PATH: `${join(dir, "bin")}:/usr/bin:/bin`, CHANGED: changed, GITHUB_OUTPUT: "output" } });
    if (changed !== "true" && changed !== "false") { assert.equal(run.status, 1); assert.match(run.stderr, /did not say/); assert.equal(readFileSync(join(dir, "output"), "utf8"), ""); return readFileSync(join(dir, "calls"), "utf8"); }
    assert.deepEqual([run.status, run.stderr, readFileSync(join(dir, "output"), "utf8")], [0, "", "sha=1234abcd\n"]);
    return readFileSync(join(dir, "calls"), "utf8");
  };
  assert.match(push("true"), /^config user\.name .*\nconfig user\.email .*\nadd data\ncommit -m data: \d{4}-\d\d-\d\d\npush\nrev-parse HEAD\n$/);
  assert.equal(push("false"), "rev-parse HEAD\n");
  for (const neither of ["", "True", "yes"]) assert.equal(push(neither), "", neither); // the run did not say: git is not even asked
});
test("a push step that cannot name its commit fails", () => {
  const dir = tree({ "bin/git": '#!/bin/sh\n[ "$1" != rev-parse ]\n', output: "" });
  chmodSync(join(dir, "bin/git"), 0o755);
  for (const CHANGED of ["true", "false"]) {
    const run = spawnSync("bash", ["-e", "-c", runs("data")[2]!], { cwd: dir, encoding: "utf8", env: { PATH: `${join(dir, "bin")}:/usr/bin:/bin`, CHANGED, GITHUB_OUTPUT: "output" } });
    assert.deepEqual([run.status, readFileSync(join(dir, "output"), "utf8")], [1, ""], CHANGED);
  }
});

// ---- The source
test("a raw-HTML sink fails the source check", () => { for (const bad of ["set:html", "{@html x}", ".innerHTML =", "eval("]) assert.equal(checkSource(withFile(`<p>${bad}</p>`)).length, 1); assert.deepEqual(checkSource("src"), []); });
test("so do the other ways to write raw HTML", () => { for (const bad of [".outerHTML =", "insertAdjacentHTML(", "document.write(", "new Function(", "setHTMLUnsafe(", "srcdoc="]) assert.equal(checkSource(withFile(bad)).length, 1, bad); });
test("a finding in the source names the file, the line and the sink", () => assert.match(checkSource(tree({ "a/b.ts": "one\ntwo eval(x)\n" })).join(), /^a\/b\.ts:2: .*eval/));
test("a word that only holds the letters passes", () => assert.deepEqual(checkSource(withFile("medieval (times), evaluate(x)")), []));
test("eval by another road, and another framework's raw HTML", () => { for (const bad of ['(0, eval)("x")', 'globalThis["eval"]', "dangerouslySetInnerHTML=", 'Function("x")()', "createContextualFragment("]) assert.equal(checkSource(withFile(bad)).length, 1, bad); });
test("a source folder without files is no pass", () => { for (const dir of [tree({}), "no/such/folder"]) assert.match(checkSource(dir).join(), /holds no file/); });
test("a link in the source is not passed over", () => { const dir = tree({ "a.ts": "x" }); symlinkSync("a.ts", join(dir, "b.ts")); assert.match(checkSource(dir).join(), /^b\.ts: .*link/); });

test("a property that only begins with on is no event", () => {
  for (const fine of ["<Chart once={true} />", '<Chart only="JP" />', "<Chart one={1} online={x} />"]) assert.deepEqual(checkSource(withFile(fine)), [], fine);
  for (const event of ["load", "error", "input", "pointerdown", "keydown", "focus", "toggle", "submit", "animationend", "beforeunload", "scrollend", "mouseover", "wheel", "touchstart", "paste"]) assert.equal(checkSource(withFile(`<b on${event}="x">`)).length, 1, event);
});
test("the review's ways round the source check", () => {
  for (const bad of ['document["write"](x)', '<b onclick="go()">', "<b onclick={go}>", "<b onclick=go()>", '<a href="javascript:go()">', "<script is:inline>", "<script define:vars={{ a }}>", '<script src="/x.js">', 'setTimeout("go()")', "unescapeHTML(x)"]) assert.equal(checkSource(withFile(bad)).length, 1, bad);
  for (const fine of ["<script>", "const one = 1; const only = one;", "setTimeout(() => go(), 1)", "</script>", "?once=1"]) assert.deepEqual(checkSource(withFile(fine)), [], fine);
});

// ---- The tree
const planted = [["/Users", "somebody", "x"].join("/"), address, "ghp_" + "a".repeat(36), ["-----BEGIN", "PRIVATE", "KEY-----"].join(" ")];
test("the tree scan finds what must not be pushed", () => { for (const bad of planted) assert.equal(scanTree(withFile(bad)).length, 1); });
test("the tree as it is passes the scan", () => assert.deepEqual(scanTree("."), []));
test("home folders of every system are found, and an address on a site is none", () => {
  for (const bad of [["/home", "somebody", "x"].join("/"), ["/home", "山田", "x"].join("/"), ["/Users", "山田", "x"].join("/"), ["/Users", "somebody"].join("/"), ["C:", "Users", "somebody"].join("\\"), ["file:/", "Users", "somebody", "x"].join("/")]) assert.equal(scanTree(withFile(`at ${bad}`)).length, 1, bad);
  assert.deepEqual(scanTree(withFile("https://example.com/home/page, /Users/<name>/, /home/<name>/")), []);
});
test("each known kind of token is found", () => {
  const body = "Ab12".repeat(6); // 24 characters: too short for the rule on long runs
  const tokens = [...["ghp", "gho", "ghu", "ghs", "ghr", "github_pat", "cfat", "npm", "sk"].map((kind) => `${kind}_${body}`), ...["sk", "xoxb", "glpat"].map((kind) => `${kind}-${body}`), "AKIA" + "AB12".repeat(4), "AIza" + "Ab12".repeat(8)];
  for (const token of tokens) assert.equal(scanTree(withFile(`key = "${token}"`)).length, 1, token.slice(0, 6));
});
test("a token is found with the dashes in it, and a word that only ends like one is none", () => {
  const [low, high] = ["Ab1_".repeat(6), "Ab1-".repeat(6)];
  for (const token of [`ghp_${low}`, `sk-${low}`, `sk-${high}`, `AIza${low}${low.slice(0, 8)}`, `AIza${high}${high.slice(0, 8)}`, "ASIA" + "AB12".repeat(4), `cfut_${low}`, `cfk_${low}`, `cfoat_${low}`, `rk_${low}`]) assert.equal(scanTree(withFile(`key = "${token}"`)).length, 1, token.slice(0, 6));
  for (const letter of ["a", "Z", "0"]) assert.deepEqual(scanTree(withFile(`${letter}sk_${low}`)), [], letter);
});
test("an address of any form is found", () => { for (const [name, host] of [["a.", "example.com"], ["a+", "example.com"], ["a-", "example.com"], ["a", "my-host.co.jp"], ["A", "EXAMPLE.COM"]]) assert.equal(scanTree(withFile(`to ${[name, host].join("@")}`)).length, 1, `${name} ${host}`); });
test("each kind of private key is found", () => { for (const kind of ["RSA", "EC", "OPENSSH", "PGP", "SSH2 ENCRYPTED"]) assert.equal(scanTree(withFile(["-----BEGIN", kind, "PRIVATE", "KEY"].join(" "))).length, 1, kind); });
test("a long run counts only with eight different characters", () => {
  for (const ruler of ["-".repeat(70), "y".repeat(500), "AU".repeat(40), "1234567".repeat(8)]) assert.deepEqual(scanTree(withFile(`// ${ruler}`)), [], ruler.slice(0, 7));
  for (const run of [sha, checksum, ...["ghijklmn", "GhijKlmn", "ghi_klmn", "ghi-klmn"].map((part) => part.repeat(5))]) assert.equal(scanTree(withFile(run)).length, 1, run.slice(0, 8));
  assert.deepEqual(scanTree(withFile("ghijklmn".repeat(5).slice(1))), []);
});
test("32 hexadecimal digits are an account number or a key", () => { assert.equal(scanTree(withFile(`id: ${hex.repeat(2)}`)).length, 1); assert.deepEqual(scanTree(withFile(`id: ${hex.repeat(2).slice(1)}`)), []); });
test("a finding in the tree says where and what kind, and does not repeat what it found", () => {
  const found = scanTree(tree({ "a/b.txt": `one\n${planted[2]}\n` })).join();
  assert.match(found, /^a\/b\.txt:2: .*token/); assert.doesNotMatch(found, /aaaa/);
});
test("the scan skips what .gitignore names and reads what it takes back", () => {
  const files = ["node_modules/a/b.js", "src/node_modules/c.js", "dist/index.html", ".env.local", "big.xlsx", "fixtures/xlsx/deep/other.xlsx", "dist.ts", "fixtures/xlsx/small.xlsx", "tests/dist/page.test.ts", "old-notes/my-list.txt"];
  const dir = tree({ ".gitignore": "# a comment\n\nold-notes/my-list.txt\nnode_modules/\n/dist/\n.env*\n*.xlsx\n!fixtures/xlsx/*.xlsx\n", ...Object.fromEntries(files.map((path) => [path, address])) });
  assert.deepEqual(scanTree(dir).map((found) => found.split(":")[0]).sort(), ["dist.ts", "fixtures/xlsx/small.xlsx", "tests/dist/page.test.ts"]);
});
test("the line of .gitignore that stops the scan is named by its number", () => assert.throws(() => scanTree(tree({ ".gitignore": `# x\n\nfile?${address}\n` })), (error: Error) => /^\.gitignore:3: /.test(error.message) && !error.message.includes("someone")));
test("a line of .gitignore the scan cannot read stops it", () => { for (const line of ["a/**/b", "file?.txt", "[ab].txt", "a\\ b"]) assert.throws(() => scanTree(tree({ ".gitignore": `${line}\n` })), /gitignore/, line); });
test("the target of a link is read", () => { const dir = tree({ "a.txt": "x" }); symlinkSync(planted[0], join(dir, "link")); assert.equal(scanTree(dir).length, 1); });
const workflow = ".github/workflows/daily.yml";
test("a pinned action passes in daily.yml only, and only on its own line", () => {
  const uses = `      - uses: actions/checkout@${sha} # v1.2.3\n`;
  assert.deepEqual(scanTree(tree({ [workflow]: uses })), []);
  assert.deepEqual(scanTree(tree({ [workflow]: uses.replace(" # v1.2.3", "") })), []);
  assert.equal(scanTree(tree({ "other.yml": uses })).length, 1);
  assert.equal(scanTree(tree({ [workflow]: `      - run: echo ${sha}\n` })).length, 1);
  assert.equal(scanTree(tree({ [workflow]: uses.replace("v1.2.3", address) })).length, 1);
});
test("the bot's address passes in daily.yml only", () => { assert.deepEqual(scanTree(tree({ [workflow]: `git config user.email "${bot}"\n` })), []); assert.equal(scanTree(tree({ "a.txt": bot })).length, 1); });
test("no other address passes there: not a person's at the same host, not the bot's name at another", () => { for (const [name, host] of [["1234+someone", "users.noreply.github.com"], ["41898282+github-actions[bot]", "example.com"]]) assert.equal(scanTree(tree({ [workflow]: [name, host].join("@") })).length, 1, name); });
test("a checksum passes in a seed file only, and only after its own key", () => {
  const row = `{ "month": "2019-01", "sha256": "${checksum}" }`;
  assert.deepEqual(scanTree(tree({ "data/seed/x.json": row })), []);
  assert.deepEqual(scanTree(tree({ "data/seed/x.json": `[${row}, ${row}]` })), []);
  assert.equal(scanTree(tree({ "data/series/x.json": row })).length, 1);
  assert.equal(scanTree(tree({ "data/seed/x.json": row.replace("sha256", "token") })).length, 1);
});
test("the lockfile may hold checksums, and nothing else the scan looks for", () => { for (const bad of planted) assert.equal(scanTree(tree({ "package-lock.json": bad })).length, 1); });
test("no other file may, a second lockfile included", () => { assert.deepEqual(scanTree(tree({ "package-lock.json": checksum })), []); assert.equal(scanTree(tree({ "sub/package-lock.json": checksum })).length, 1); });
const FONTS = ["archivo.woff2", "site-ja.woff2"];
const font = (name: string) => readFileSync(join("public/fonts", name));
test("the site's fonts pass, each under its own name, in public/fonts and in the built site", () => {
  for (const name of FONTS) for (const folder of ["public/fonts", "fonts"]) assert.deepEqual(scanTree(tree({ [`${folder}/${name}`]: font(name) })), [], `${folder}/${name}`);
});
test("a font with one changed byte or one more is refused", () => {
  for (const name of FONTS) {
    const changed = font(name); changed[changed.length - 1]! ^= 1;
    for (const bytes of [changed, Buffer.concat([font(name), Buffer.from("x")])]) assert.match(scanTree(tree({ [`public/fonts/${name}`]: bytes })).join(), /^public\/fonts\/.*cannot read/, name);
  }
});
test("a font under another name or in another folder is refused", () => {
  for (const path of [`public/fonts/${FONTS[1]}`, "public/fonts/other.woff2", `public/${FONTS[0]}`, `src/fonts/${FONTS[0]}`, `public/fonts/more/${FONTS[0]}`]) assert.match(scanTree(tree({ [path]: font(FONTS[0]!) })).join(), /cannot read/, path);
});
const PICTURES = ["share-en.png", "share-ja.png"];
test("the two share pictures pass in public/ and in the built site, byte for byte and under their own names only", () => {
  const picture = (name: string) => readFileSync(join("public", name)), read = (path: string, bytes: Buffer) => scanTree(tree({ [path]: bytes })).join();
  for (const [i, name] of PICTURES.entries()) {
    for (const path of [`public/${name}`, name]) assert.equal(read(path, picture(name)), "", path);
    const changed = picture(name); changed[changed.length - 1]! ^= 1;
    for (const bytes of [changed, Buffer.concat([picture(name), Buffer.from("x")])]) assert.match(read(`public/${name}`, bytes), /cannot read/, name);
    for (const path of [`public/${PICTURES[1 - i]}`, "public/other.png", `public/fonts/${name}`, `src/${name}`]) assert.match(read(path, picture(name)), /cannot read/, path);
  }
  const cwd = tree({ ".gitignore": "/dist/\n", ...Object.fromEntries(PICTURES.flatMap((name) => [[`public/${name}`, picture(name)], [`dist/${name}`, picture(name)]])) });
  for (const args of [[], ["dist"]]) assert.doesNotMatch(scan(cwd, args).stderr, /share-/);
});
test("the fonts' checksums pass in the scan's own file only, and no other checksum does", () => {
  const own = readFileSync("scripts/scan-tree.ts", "utf8"), sums = own.match(/"[0-9a-f]{64}"/g) ?? [];
  assert.equal(sums.length, FONTS.length + PICTURES.length + 1); // and the picture of README.md
  assert.deepEqual(scanTree(tree({ "scripts/scan-tree.ts": own })), []);
  for (const sum of sums) assert.equal(scanTree(tree({ "scripts/other.ts": sum })).length, 1);
  assert.equal(scanTree(tree({ "scripts/scan-tree.ts": `"${checksum}"` })).length, 1);
});
test("our .gitignore keeps the private and the built out, and the tests in", () => {
  const kept = ["tests/dist/page.test.ts", "fixtures/xlsx/small.xlsx"], left = [".wrangler/cache/a.json", ".dev.vars", ".dev.vars.production", "dist/a.html", "node_modules/a.js", ".astro/a", ".claude/settings.json", ".env", ".env.local", ".DS_Store", "src/.DS_Store", "a.xls", "data/a.xlsx", "downloads/a.csv"];
  const dir = tree({ ".gitignore": readFileSync(".gitignore", "utf8"), ...Object.fromEntries([...kept, ...left].map((path) => [path, address])) });
  assert.deepEqual(scanTree(dir).map((found) => found.split(":")[0]).sort(), kept.toSorted());
});
// Beside the ones above: places where a scan of plain text would see nothing and say nothing.
test("a tree without files is no pass", () => assert.match(scanTree(tree({})).join(), /holds no file/));
test("git's own folder is not read, for it is never pushed", () => assert.deepEqual(scanTree(tree({ ".git/config": address, "a.txt": "x" })), []));
test("a second .gitignore further down stops the scan", () => assert.throws(() => scanTree(tree({ "a.txt": "x", "sub/.gitignore": "!*.xls\n" })), /sub\/\.gitignore/));
test("the name of a file or a folder is read, and not repeated either", () => {
  for (const path of [`sub/for ${address}.txt`, `sub/for ${address}/a.txt`]) {
    const found = scanTree(tree({ [path]: planted[2]! }));
    assert.equal(found.length, 1, path); assert.match(found.join(), /^sub: .*name.*email/); assert.doesNotMatch(found.join(), /someone/);
  }
  assert.match(scanTree(tree({ [`${address}.txt`]: "x" })).join(), /^\.: .*name.*email/);
  assert.equal(scanTree(tree({ [`${address}/a.txt`]: "x", [`${address}/b.txt`]: "x" })).length, 1); // said once
});
test("an address written for a link or a page is an address", () => { for (const at of ["%40", "&#64;", "&#x40;"]) assert.equal(scanTree(withFile(address.replace("@", at))).length, 1, at); });
test("home folders in a relative path, in JSON and in a tool's folder name are found", () => {
  for (const bad of [["..", "..", "Users", "somebody", "x"].join("/"), ["..", "home", "somebody", "x"].join("/"), ["C:", "Users", "somebody"].join("\\\\"), ["", "Users", "somebody", "project"].join("-")]) assert.equal(scanTree(withFile(`"${bad}"`)).length, 1, bad);
});
test("an npm login line is a token, whatever its form", () => { for (const key of ["_authToken", "_auth", "_password"]) assert.equal(scanTree(tree({ ".npmrc": `//registry.npmjs.org/:${key}=x\n` })).length, 1, key); });
test("text in two-byte form is read", () => assert.equal(scanTree(tree({ "a.csv": Buffer.from(`one\n${address}\n`, "utf16le") })).length, 1));
test("a file the scan cannot read is no pass", () => assert.match(scanTree(tree({ "a.png": picture })).join(), /^a\.png: .*cannot read/));
/** A zip file with one part. The sizes of a packed part (method 8) are left at 0, as some programs write them. */
function zip(name: string, packed: Uint8Array, method = 8): Uint8Array {
  const header = Buffer.alloc(30);
  header.write("PK\x03\x04", "latin1"); header.writeUInt16LE(method, 8); header.writeUInt16LE(name.length, 26);
  if (method === 0) header.writeUInt32LE(packed.length, 18);
  return Buffer.concat([header, Buffer.from(name), packed]);
}
test("the scan reads inside a workbook", () => {
  assert.equal(scanTree(tree({ "a.xlsx": zip("xl/sharedStrings.xml", deflateRawSync(`<si><t>${address}</t></si>`)) })).length, 1);
  assert.deepEqual(scanTree(tree({ "a.xlsx": zip("xl/sharedStrings.xml", deflateRawSync("<si><t>eggs</t></si>")) })), []);
  assert.match(scanTree(tree({ "a.xlsx": zip("xl/sharedStrings.xml", Buffer.from("not packed at all")) })).join(), /^a\.xlsx: .*cannot read/);
});
test("only text is read as text: a tab and an end of line pass, other signs that cannot be printed do not", () => {
  for (const code of [1, 5, 8, 14, 20, 31]) assert.match(scanTree(withFile(`a${String.fromCharCode(code)}b`)).join(), /cannot read/, String(code));
  for (const code of [9, 10, 12, 13]) assert.deepEqual(scanTree(withFile(`a${String.fromCharCode(code)}b`)), [], String(code));
});
test("the names in a zip and the words after its last part are read", () => {
  const eggs = deflateRawSync("<t>eggs</t>");
  assert.equal(scanTree(tree({ "a.xlsx": zip(`for ${address}.xml`, eggs) })).length, 1);
  assert.equal(scanTree(tree({ "a.xlsx": Buffer.concat([zip("a.xml", eggs), Buffer.from(` by ${address}`)]) })).length, 1);
});
test("every part of a zip is read, not the first alone", () => {
  const eggs = zip("a.xml", deflateRawSync("<t>eggs</t>")), stored = zip("b.xml", Buffer.from("<t>milk</t>"), 0), found = zip("c.xml", deflateRawSync(`<t>${address}</t>`));
  for (const parts of [[eggs, found], [stored, found], [eggs, stored, found, eggs]]) assert.equal(scanTree(tree({ "a.xlsx": Buffer.concat(parts) })).length, 1);
});
test("the scan reads a zip inside a zip, and does not pass over a picture in one", () => {
  const inner = zip("a.xml", deflateRawSync(`<t>${address}</t>`));
  for (const [method, pack] of [[8, deflateRawSync], [0, (bytes: Uint8Array) => bytes]] as const) {
    assert.equal(scanTree(tree({ "a.xlsx": zip("xl/embeddings/b.xlsx", pack(inner), method) })).length, 1, `zip, method ${method}`);
    assert.match(scanTree(tree({ "a.xlsx": zip("xl/media/b.png", pack(picture), method) })).join(), /^a\.xlsx: .*cannot read/, `picture, method ${method}`);
    assert.deepEqual(scanTree(tree({ "a.xlsx": zip("a.xml", pack(Buffer.from("<t>eggs</t>")), method) })), [], `text, method ${method}`);
  }
  const unsized = zip("a.png", picture, 0); unsized[6] = 8; unsized.fill(0, 18, 22); // the size stands after the data
  assert.match(scanTree(tree({ "a.xlsx": unsized })).join(), /^a\.xlsx: .*cannot read/);
});
test("a document that names its author, a company or a manager is found", () => {
  for (const tag of ["dc:creator", "cp:lastModifiedBy", "Company", "Manager"]) {
    assert.equal(scanTree(withFile(`<${tag} a="b">A Person</${tag}>`)).length, 1, tag);
    assert.match(scanTree(tree({ "a.xlsx": zip("docProps/core.xml", deflateRawSync(`<${tag}>A Person</${tag}>`)) })).join(), /^a\.xlsx.*author/, tag);
    for (const empty of ["", " "]) assert.deepEqual(scanTree(tree({ "a.xlsx": zip("docProps/core.xml", deflateRawSync(`<${tag}>${empty}</${tag}>`)) })), [], tag);
  }
});

// The review, finding 11. In parts, so that this file passes the scan it tests.
const join0 = (...parts: string[]) => parts.join(""), mixed = join0("aB3dE5gH7jK9mN1p", "Q3sT5vW7yZ9bC2dF"), uuid = ["3f2b8c1e", "9d4a", "4e6f", "8a7b", "5c0d1e2f3a4b"].join("-");
const SECRETS: Record<string, string> = {
  "a password": join0("pass", "word: correcthorse"), "a password in quotes": join0('"pass', 'word": "correct horse"'), "a password in capitals": join0("DB_PASS", "WORD=hunter2hunter2"),
  "a login header": join0("Authorization: Ba", "sic dXNlcjpwYXNzd29yZA=="), "a bearer header": join0("Bea", "rer aB3dE5gH7jK9"),
  "a key of 32": mixed, "a key of 39": join0(mixed, "x4Y6z8A"), "a UUID as a secret": join0("client_sec", `ret: ${uuid}`),
  "an AWS secret": join0("aws_sec", "ret_access_key = ", "aB3dE5gH7j/K9mN1pQ3s", "T5vW7yZ9b+C2dF4hJ6kL"), "an API key": join0("api", `Key: "${uuid.slice(0, 13)}"`), "a token": join0("tok", "en=abcd1234"),
  "a Slack webhook": ["https://hooks.slack.com", "services", "T0", "B0", "x"].join("/"),
  "an SSH key": join0("ssh-", "ed25519 AAAA", "C3NzaC1l somebody"), "another SSH key": join0("ecdsa-sha2-", "nistp256 AAAA", "E2Vj"),
};
const NAMES: Record<string, string> = {
  "a home folder in small letters": ["/users", "somebody", "x"].join("/"), "one on Windows": ["c:", "users", "somebody"].join("\\"),
  "an author in package.json": join0('  "auth', 'or": "A Person",'), "an author as an object": join0('"auth', 'or": { "name": "A" }'), "an author in a page": join0('<meta name="auth', 'or" content="A Person">'), "an author in a comment": join0(" * @auth", "or A Person"),
  "a copyright line": join0("Copy", "right 2026 A Person"), "one with the sign": join0("\u00a9 ", "2026 A Person"), "one with a name first": join0("Copy", "right A Person"), "one for a page": join0("&co", "py; A Person"),
  "a phone": ["03", "1234", "5678"].join("-"), "a mobile": ["090", "1234", "5678"].join("-"), "a mobile in one piece": join0("0801", "2345678"), "a phone from abroad": join0("+81 90", " 1234 5678"), "one in the US": ["212", "555", "0123"].join("-"),
  "a Japanese domain": ["someone", "例え.jp"].join("@"), "a Japanese ending": ["someone", "example.みんな"].join("@"), "a wide sign": ["someone", "example.com"].join("\uff20"),
};
test("ordinary secrets are found, once, and not repeated", () => { for (const [what, text] of Object.entries(SECRETS)) { const found = scanTree(tree({ "note.txt": `x\n${text}\n` })); assert.equal(found.length, 1, `${what}: ${found.length}`); assert.match(found[0]!, /^note\.txt:2: [a-zA-Z ,-]+$/, what); } });
test("names, phone numbers and addresses are found", () => { for (const [what, text] of Object.entries(NAMES)) assert.equal(scanTree(tree({ "note.txt": text })).length, 1, what); });
test("ordinary text is not taken for a secret", () => {
  for (const text of ["no password is needed", "token: string", 'token: ""', "a basic understanding", "2019-01-02", "0003421913", uuid, "src/pages/en/index.astro/and/a/long/path/of/many/words", "https://example.com/users/page", "author: ", "copyright rules apply", "\u00a9", "the secret: it works", "555-0123", "+0.5 -1.25 +2.75 -3.125"]) assert.deepEqual(scanTree(withFile(text)), [], text);
});
const scan = (cwd: string, args: string[], env: Record<string, string> = {}) => spawnSync(process.execPath, [resolve("scripts/scan-tree.ts"), ...args], { cwd, encoding: "utf8", env: { PATH: process.env.PATH, ...env } });
test("words from a private file are searched for, and never printed", () => {
  const words = join(tree({ "words.txt": "Jane Roe\r\n\n山田\nAcme\n" }), "words.txt");
  const cwd = tree({ "a.txt": "one\nby jane_roe\n", "b.txt": "株式会社山田商店", "c.txt": "ACME", "f.txt": "ＡＣＭＥ", "d.txt": "acmeist janes roe", "e/janeroe.txt": "x" });
  const run = scan(cwd, [], { PRIVATE_WORDS_FILE: words });
  assert.equal(run.status, 1);
  assert.deepEqual(run.stderr.trim().split("\n").map((line) => line.split(": ")[1]).sort(), ["a.txt:2", "b.txt:1", "c.txt:1", "e", "f.txt:1"]);
  assert.doesNotMatch(run.stderr + run.stdout, /jane|roe|山田|acme/i);
});
test("without that file the scan says that names were not searched for", () => { const run = scan(tree({ "a.txt": "x" }), []); assert.equal(run.status, 0); assert.match(run.stdout, /names were not searched for/); });
test("a private file that is missing, empty or inside the repository stops the scan, unnamed", () => {
  const cwd = tree({ "a.txt": "x", "words.txt": "Acme" }), empty = join(tree({ "w.txt": "\n \n" }), "w.txt");
  for (const file of [join(cwd, "words.txt"), "words.txt", empty, join(cwd, "..", "no-such-file")]) { const run = scan(cwd, [], { PRIVATE_WORDS_FILE: file }); assert.equal(run.status, 1, file); assert.match(run.stderr, /PRIVATE_WORDS_FILE/); assert.ok(!run.stderr.includes(cwd)); }
});
// Finding 20, and what stood beside it.
test("no message prints a name that holds a private word", () => {
  const words = join(tree({ "words.txt": "Acme" }), "words.txt");
  const say = (files: Record<string, string>, ...args: string[]) => { const cwd = tree(files), run = scan(cwd, args, { PRIVATE_WORDS_FILE: words }); assert.equal(run.status, 1); assert.doesNotMatch(run.stdout + run.stderr, /acme/i); return run.stderr; };
  assert.match(say({ "public/acme.txt": "x" }), /a file in public\/ whose name holds a private word: not on the list/);
  assert.match(say({ "dist/acme.txt": "x" }, "dist"), /a file of the built site whose name holds a private word: not on the list/);
  assert.match(say({ "a.txt": "x", "acme/.gitignore": "x" }), /\.gitignore in a folder whose name holds a private word/);
  const cwd = tree({ "acme/a.txt": "x" }); chmodSync(join(cwd, "acme"), 0o000);
  try { const run = scan(cwd, [], { PRIVATE_WORDS_FILE: words }); assert.equal(run.status, 1); assert.match(run.stderr, /cannot be read \(EACCES\)/); assert.doesNotMatch(run.stderr, /acme/i); } finally { chmodSync(join(cwd, "acme"), 0o755); }
});
test("pass, pwd and the Japanese word count too, and words that only hold them do not", () => {
  const japanese = "パス" + "ワード", value = ["hunter2", "hunter2"].join("");
  for (const text of [`DB_PA${"SS"}=${value}`, `"p${"wd"}": "${value}"`, `${japanese}：${value}`, `${japanese}は ${value}`, `${japanese}: ${value}`]) assert.equal(scanTree(withFile(text)).length, 1, text.slice(0, 5));
  for (const fine of ["compass: northwards", "passes: everything", "bypass = something", `${japanese}は不要です。そのままお進みください。`, '"schema": "pass"']) assert.deepEqual(scanTree(withFile(fine)), [], fine);
});
// Finding 14.
test("only files we know stand in public/ and in the built site", () => {
  const cwd = tree({ ".gitignore": "/dist/\n", "public/x.html": "<p>x</p>", "public/_headers": "/*", "public/fonts/x.txt": "x", "dist/index.html": "x", "dist/en/index.html": "x", ...Object.fromEntries(["", "prices/", "tools/", "tools/loan/", "reports/", "reports/2026-11/", "about/", "about/how-built/"].map((path) => [`dist/ja/${path}index.html`, "x"])), "dist/en/method/index.html": "x", "dist/en/tools/cars/index.html": "x", "dist/en/reports/2026-13/index.html": "x", "dist/en/about/x.html": "x", "dist/fr/index.html": "x", "dist/_astro/text.CDaVMhBT.css": "x", "dist/_astro/a.b_c.D-1.js": "x", "dist/x.html": "x", "dist/_astro/x.html": "x", "dist/en/x.js": "x" });
  const strange = (run: { stderr: string }) => run.stderr.trim().split("\n").map((line) => { assert.match(line, /not on the list/); return line.split(": ")[1]; }).sort();
  assert.deepEqual(strange(scan(cwd, [])), ["public/fonts/x.txt", "public/x.html"]);
  assert.deepEqual(strange(scan(cwd, ["dist"])), ["_astro/x.html", "en/about/x.html", "en/method/index.html", "en/reports/2026-13/index.html", "en/tools/cars/index.html", "en/x.js", "fr/index.html", "x.html"]);
});

// ---- npm
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
test("npm rules are in place", () => { const rc = readFileSync(".npmrc", "utf8"); for (const line of ["ignore-scripts=true", "min-release-age=3", "engine-strict=true"]) assert.ok(rc.includes(line)); assert.deepEqual(pkg.engines, { node: ">=24.12.0", npm: ">=11.10.0" }); });
test("npm test, which the job that may write runs, starts our own tests and nothing else", () => assert.equal(pkg.scripts.test, 'node --test "tests/unit/**/*.test.ts"'));
test("npm run check runs all four checks, and stops at the first that finds something", () => assert.equal(pkg.scripts.check, ["check-source", "check-workflows", "check-lockfile", "scan-tree"].map((name) => `node scripts/${name}.ts`).join(" && ")));
// Node ends with code 0 when a pattern fits no file: a folder that got lost would look like a pass.
// tests/unit/commands.test.ts asks the same, so that neither suite can go missing alone.
test("each test command finds its files", () => { for (const name of ["test", "test:site", "test:dist"]) assert.ok(globSync(/^node --test "([^"]+)"$/.exec(pkg.scripts[name])?.[1] ?? "").length > 0, name); });
test("no script that npm would skip", () => assert.deepEqual(Object.keys(pkg.scripts).filter((name) => /^(pre|post)/.test(name)), []));
const lock = readFileSync("package-lock.json", "utf8");
test("the lockfile passes", () => assert.deepEqual(checkLockfile(lock), []));
test("a package from elsewhere fails", () => assert.match(checkLockfile(lock.replace("https://registry.npmjs.org/astro/", "https://example.com/astro/")).join(), /astro.*registry/));
test("an address that names another package fails", () => assert.match(checkLockfile(lock.replace("https://registry.npmjs.org/astro/-/astro-", "https://registry.npmjs.org/astra/-/astra-")).join(), /astro.*another package/));
test("a package without a checksum fails", () => { const changed = JSON.parse(lock); delete changed.packages["node_modules/astro"].integrity; assert.match(checkLockfile(JSON.stringify(changed)).join(), /astro.*integrity/); });
test("a new install script fails", () => assert.match(checkLockfile(lock.replace('"node_modules/astro": {', '"node_modules/astro": { "hasInstallScript": true,')).join(), /astro.*install script/));
test("text that is no lockfile fails", () => { for (const bad of ["", "{}", '{"lockfileVersion":1}']) assert.notDeepEqual(checkLockfile(bad), [], bad); });
test("a lockfile of an older form fails", () => assert.match(checkLockfile(lock.replace('"lockfileVersion": 3', '"lockfileVersion": 2')).join(), /version 3/));
test("a weaker checksum fails", () => { const changed = JSON.parse(lock); changed.packages["node_modules/astro"].integrity = "sha1-2jmj7l5rSw0yVb/vlWAYkK/YBwk="; assert.match(checkLockfile(JSON.stringify(changed)).join(), /astro.*integrity/); });
test("an install script is excused for one version only", () => { const changed = JSON.parse(lock), entry = changed.packages["node_modules/fsevents"]; entry.resolved = entry.resolved.replace(entry.version, "9.9.9"); entry.version = "9.9.9"; assert.match(checkLockfile(JSON.stringify(changed)).join(), /fsevents.*install script/); });
test("a package that is only a link, and a lockfile without packages, are no pass", () => {
  const changed = JSON.parse(lock); changed.packages["node_modules/mine"] = { resolved: "../mine", link: true };
  assert.match(checkLockfile(JSON.stringify(changed)).join(), /mine.*registry/);
  assert.match(checkLockfile('{ "lockfileVersion": 3, "packages": { "": {} } }').join(), /no package/);
});

// ---- The release
test("the terms of the US data service stop the release until its owner has read them, or has accepted going out without that, on a named day", () => {
  const found = (says: string, over = {}) => checkRelease({ series: [{ id: "us", route: "POST https://api.bls.gov/publicAPI/v1/timeseries/data/", licence: `Public domain. ${says}`, credit: "x", ...over }] }).join();
  for (const good of ["Terms of the data service: read by the site's owner on 2027-01-03.", "Terms of the data service: unread; the site's owner accepted on 2027-01-03 to go out without that."]) assert.equal(found(good), "", good);
  for (const bad of ["", "Nobody has read the terms.", "Terms of the data service: unread.", "Terms of the data service: read by a session on 2027-01-03.", "Terms of the data service: read by the site's owner.", "Terms of the data service: read by the site's owner on 2027-02-30.", "Terms of the data service: read by the site's owner on <date>.", "Terms of the data service: unread; the site's owner accepted on soon to go out without that.",
    "Terms of the data service: unread; the site's owner accepted on 2027-01-03 to go out without that. The rest is unread."]) assert.match(found(bad), /^us: licence/, bad);
  assert.match(found("Terms of the data service: read by the site's owner on 2027-01-03.", { credit: "unread" }), /^us: credit/); assert.equal(checkRelease({ series: [{ id: "jp", route: "https://www.e-stat.go.jp/x", licence: "x", credit: "x" }] }).length, 0);
});
test("no release while terms are unread", () => { assert.match(checkRelease({ contract: 1, series: [{ id: "a", licence: "The provider's terms are unread.", credit: "x" }] }).join(), /a.*unread/); assert.deepEqual(checkRelease({ contract: 1, series: [{ id: "a", licence: "Public domain", credit: "x" }] }), []); });
test("the credit counts too, and a registry without licences is no pass", () => {
  assert.match(checkRelease({ contract: 1, series: [{ id: "b", licence: "x", credit: "Terms unread" }] }).join(), /b.*credit.*unread/);
  for (const bad of [null, {}, { series: [] }, { series: [{ id: "c" }] }]) assert.notDeepEqual(checkRelease(bad), [], JSON.stringify(bad));
});
test("no release while a page behind one of our sentences is unread", () => {
  const settled = [{ id: "a", state: "read" }, { id: "b", state: "left out" }];
  assert.deepEqual(checkUnread(settled), []);
  assert.deepEqual(checkUnread([...settled, { id: "c", state: "unread" }, { id: "d", state: "unread" }]).map((found) => found.split(":")[0]), ["c", "d"]);
  for (const state of ["Read", "read ", "", "done", undefined, null, true, ["read"]]) assert.match(checkUnread([{ id: "e", state }]).join(), /^e: /, String(state));
  for (const entry of [null, "read", { state: "unread" }]) assert.match(checkUnread([entry]).join(), /^UNREAD\[0\]: /, JSON.stringify(entry));
  const bySession = { id: "s", state: "read by a session", reading: { by: "worker1, an AI session", on: "2026-12-31" }, pages: ["https://www.eia.gov/x"] }; assert.deepEqual(checkUnread([bySession, { ...bySession, pages: ["https://www5.cao.go.jp/x", "https://example.com/"] }]), []);
  for (const over of [{ reading: undefined }, { reading: { by: " ", on: "2026-12-31" } }, { reading: { by: "a" } }, { reading: { by: "a", on: "today" } }, { reading: { by: "a", on: "2026-13-31" } }, { pages: undefined }, { pages: [] }, { pages: ["https://example.com/"] }, { pages: ["http://www.eia.gov/x"] }, { pages: ["https://www.eia.gov.example.com/"] }, { pages: ["https://example.com/www.eia.gov"] }, { pages: ["https://fakego.jp/"] }]) assert.match(checkUnread([{ ...bySession, ...over }]).join(), /^s: .*official page/, JSON.stringify(over));
  for (const none of [[], undefined, null, {}]) assert.match(checkUnread(none).join(), /no entry/, JSON.stringify(none));
});
test("no release while the author's parts of how-built are off, empty or gone", () => {
  const mine = (more = {}) => ({ text: "Written by the author.", waits: "author", show: true, ...more }), other = { text: "", waits: "launch", show: false };
  const parts = (top: unknown[], who: unknown[]) => [{ id: "author", heading: "", blocks: top }, { id: "numbers", heading: "In numbers", blocks: [other] }, { id: "who", heading: "Who did what", blocks: who }], fine = parts([mine(), other], [mine(), mine()]);
  assert.deepEqual(checkAuthor({ en: fine, ja: fine }), []);
  for (const lang of ["en", "ja"]) {
    const only = (changed: unknown) => checkAuthor({ en: fine, ja: fine, [lang]: changed });
    for (const bad of [{ show: false }, { show: undefined }, { show: "true" }, { text: "" }, { text: " \n" }, { text: undefined }]) {
      assert.match(only(parts([mine(bad)], [mine()])).join(), new RegExp(`^how-built, ${lang}, the author's line: [^,]*$`), JSON.stringify(bad));
      assert.match(only(parts([mine()], [mine(), mine(bad)])).join(), new RegExp(`^how-built, ${lang}, "Who did what", sentence 2: [^,]*$`), JSON.stringify(bad));
    }
    assert.equal(only(parts([other], [])).length, 2); // the sentences are gone
    for (const none of [[], undefined, null, {}, [null], [{ id: "who" }]]) assert.equal(only(none).length, 2, JSON.stringify(none));
  }
  for (const none of [undefined, null, [], fine]) assert.equal(checkAuthor(none).length, 4);
});
test("no release while the page how-built gives a size that nobody has measured", () => {
  assert.deepEqual(checkSizes({ weight: 180, requests: 9 }), []);
  for (const [bad, count] of [[{ weight: 0, requests: 9 }, 1], [{ weight: 180, requests: 0 }, 1], [{ weight: "180", requests: 9 }, 1], [{}, 2], [undefined, 2]] as const) assert.equal(checkSizes(bad).length, count, JSON.stringify(bad));
});
test("no release without the site's full address", () => {
  for (const good of ["https://example.com", "https://prices.example.co.jp"]) assert.deepEqual(checkAddress(good), []);
  for (const bad of ["", " ", undefined, null, "example.com", "http://example.com", "https://", "https://example.com/", "https://example.com/en", "https://localhost", "https://exa mple.com"]) assert.match(checkAddress(bad).join(), /^SITE_ADDRESS: /, String(bad));
});
test("the release check as a command stops at everything the site itself leaves open, until each is settled", () => {
  const cwd = tree({ "data/registry.json": JSON.stringify({ series: [{ id: "a", licence: "Public domain", credit: "x" }] }) });
  const run = spawnSync(process.execPath, [resolve("scripts/check-release.ts")], { cwd, encoding: "utf8" });
  const open = [...checkUnread(UNREAD), ...checkAuthor(HOW_BUILT), ...checkSizes(SIZES), ...checkAddress(SITE_ADDRESS)];
  assert.equal(run.status, open.length > 0 ? 1 : 0);
  assert.deepEqual(run.stderr.split("\n").filter(Boolean), open.map((line) => `check-release: ${line}`));
  if (open.length === 0) assert.match(run.stdout, /1 series/);
});
test("every row counts, not the first alone", () => assert.match(checkRelease({ series: [{ id: "a", licence: "x", credit: "x" }, { id: "b", licence: "The provider's terms are unread", credit: "x" }] }).join(), /^b.*licence.*unread/));
test("the word counts wherever it stands", () => { for (const licence of ["Unread: the terms of the provider", "terms\nunread"]) assert.match(checkRelease({ series: [{ id: "a", licence, credit: "x" }] }).join(), /^a.*unread/, licence); });

// ---- The headers, and the scripts as commands
test("the headers hide the site and allow no outside origin", () => { const h = readFileSync("public/_headers", "utf8"); assert.match(h, /X-Robots-Tag: noindex, nofollow/); assert.match(h, /X-Content-Type-Options: nosniff/); assert.doesNotMatch(h, /https?:/); assert.match(h, /default-src 'none'/); });
test("each script prints its list and exits 1", () => {
  const cwd = tree({ "src/page.astro": "eval(", [workflow]: "on: push", "package-lock.json": "{}", "data/registry.json": "{}", "note.txt": address });
  for (const name of ["check-source", "check-workflows", "check-lockfile", "check-release", "scan-tree"]) {
    const run = spawnSync(process.execPath, [resolve(`scripts/${name}.ts`)], { cwd, encoding: "utf8" });
    assert.equal(run.status, 1, name); assert.match(run.stderr, /\S/, name);
  }
});
test("the headers, word for word: a line out of place and the host ignores them", () => assert.equal(readFileSync("public/_headers", "utf8"), [
  "/*",
  "  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "  X-Content-Type-Options: nosniff",
  "  X-Robots-Tag: noindex, nofollow",
  "  Referrer-Policy: no-referrer",
  "",
].join("\n")));
test("each script passes a good tree and says how much it read", () => {
  const cwd = tree({ "src/page.astro": "<p>x</p>", [workflow]: good, "package-lock.json": lock, "data/registry.json": JSON.stringify({ series: [{ id: "a", licence: "Public domain", credit: "x" }] }) });
  for (const [name, read] of [["check-source", /1 file/], ["check-workflows", /1 workflow/], ["check-lockfile", /\d{3} packages/], ["scan-tree", /4 files/]] as const) {
    const run = spawnSync(process.execPath, [resolve(`scripts/${name}.ts`)], { cwd, encoding: "utf8" });
    assert.deepEqual([run.status, run.stderr], [0, ""], name); assert.match(run.stdout, read, name);
  }
});
test("the scan reads the built site too, when it is named: the host gets that folder, not this one", () => {
  const cwd = tree({ ".gitignore": "/dist/\n", "a.txt": "x", "dist/index.html": address });
  const scan = (...args: string[]) => spawnSync(process.execPath, [resolve("scripts/scan-tree.ts"), ...args], { cwd, encoding: "utf8" });
  assert.equal(scan().status, 0); assert.equal(scan("dist").status, 1); assert.match(scan("dist").stderr, /index\.html:1: .*email/);
  assert.match(good.slice(good.indexOf("run: npm run build")), /run: node scripts\/scan-tree\.ts dist/);
});
test("the site's public address may stand in README.md and package.json, no other address there, and it nowhere else", () => {
  const address = (part: string) => ["https://pukapuka", part, "workers.dev"].join("."), own = /https:\/\/pukapuka\.([a-z0-9-]+)\.workers\.dev/.exec(pkg.scripts["build:live"]!)![1]!;
  for (const path of ["README.md", "package.json"]) { assert.deepEqual(scanTree(tree({ [path]: `"${address(own)}/en/"` })), []); assert.equal(scanTree(tree({ [path]: `"${address("somebody")}/en/"` })).length, 1); }
  assert.equal(scanTree(tree({ "src/a.ts": address(own) })).length, 1);
});
test("Cloudflare's build of main is the checked one, whichever command it is given", () => {
  assert.match(pkg.scripts.build!, /^if \[ "\$WORKERS_CI" = 1 \] && \[ "\$WORKERS_CI_BRANCH" = main \]; then npm run build:live; else npm run build:pages; fi$/);
  for (const step of ["check-release.ts", "npm run check", "npm run build:pages", "scan-tree.ts dist", "check-links.ts dist", "npm run test:dist"]) assert.ok(pkg.scripts["build:live"]!.includes(step), step);
  assert.doesNotMatch(pkg.scripts["build:live"]!, /;|\|\|/, "a failed check ends it");
});
