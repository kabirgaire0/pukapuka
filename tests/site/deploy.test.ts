// The way online, tried against a stand-in on this machine: nothing here opens a connection to Cloudflare.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parse } from "yaml";
import { decide } from "../../scripts/deploy-gate.ts";
import { send } from "../../scripts/deploy.ts";
import { checkWorkflow } from "../../scripts/check-workflows.ts";
import { scanTree } from "../../scripts/scan-tree.ts";

const made: string[] = []; after(() => { for (const one of made) rmSync(one, { recursive: true, force: true }); });
function tree(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "deploy-")); made.push(dir);
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); }
  return dir;
}
const HIDDEN = readFileSync("public/_headers", "utf8"), OPEN = HIDDEN.replace(/ {2}X-Robots-Tag.*\n/, "");
const FILES = { "404.html": "<p>sunk</p>", "index.html": "<p>first</p>", "en/index.html": "<p>はい</p>", "_astro/a.js": "1", "_astro/b.css": "p{}", "fonts/f.woff2": "font", "favicon.svg": "<svg/>" };
const ACCOUNT = "0123456789abcdef".repeat(2), TOKEN = ["cfat", "x1Y2".repeat(10)].join("_"), HOST = ["workers", "dev"].join("."), HERE = `https://pukapuka.some-part.${HOST}`;

// ---- The switch
const ask = (over: Partial<Parameters<typeof decide>[0]>) => decide({ to: "trial", address: HERE, ref: "refs/heads/main", event: "schedule", ...over });
test("switched off, it sends nothing and says so", () => { for (const to of [undefined, "", " "]) { const { to: goes, says, findings } = ask({ to }); assert.equal(goes, ""); assert.match(says, /switched off.*DEPLOY_TO/); assert.deepEqual(findings, []); } });
test("only main, and never a pull request", () => { for (const over of [{ ref: "refs/heads/other" }, { ref: "refs/tags/main" }, { event: "pull_request" }, { ref: undefined }]) for (const to of ["trial", "final"]) { const got = ask({ ...over, to }); assert.equal(got.to, ""); assert.equal(got.address, ""); assert.match(got.says, /nothing is sent/); } });
test("the trial has an address of its own and is built without one, so it hides", () => assert.deepEqual([ask({}).to, ask({}).address, ask({}).live, ask({}).findings], ["trial", "", `https://pukapuka-trial.some-part.${HOST}`, []]));
test("the final site is built with its address", () => { const got = ask({ to: "final" }); assert.deepEqual([got.to, got.address, got.live, got.findings], ["final", HERE, HERE, []]); });
test("a wrong setting stops the run and is not repeated", () => {
  for (const to of ["Trial", "yes", "final ,"]) { const got = ask({ to }); assert.equal(got.to, ""); assert.match(got.findings.join(), /DEPLOY_TO/); assert.ok(!got.findings.join().includes(to)); }
  for (const address of [undefined, "", `pukapuka.x.${HOST}`, `https://pukapuka.x.${HOST}/`, `https://other.x.${HOST}`, `https://pukapuka.${HOST}`, `https://pukapuka.x.${HOST}\nto=final`]) for (const to of ["trial", "final"]) { const got = ask({ to, address }); assert.equal(got.to, ""); assert.match(got.findings.join(), /SITE_ADDRESS/); }
});
test("as a program it hands GitHub three lines, and without a setting three empty ones", () => {
  for (const [DEPLOY_TO, want] of [["", "to=\naddress=\nlive=\n"], ["final", `to=final\naddress=${HERE}\nlive=${HERE}\n`]] as const) {
    const out = join(tree({ out: "" }), "out"), run = spawnSync(process.execPath, ["scripts/deploy-gate.ts"], { encoding: "utf8", env: { PATH: process.env.PATH, DEPLOY_TO, SITE_ADDRESS: DEPLOY_TO && HERE, GITHUB_REF: "refs/heads/main", GITHUB_EVENT_NAME: "push", GITHUB_OUTPUT: out } });
    assert.equal(run.status, 0, run.stderr); assert.equal(readFileSync(out, "utf8"), want); assert.match(run.stdout, DEPLOY_TO ? /pukapuka/ : /switched off/);
  }
});

// ---- The upload, by https://developers.cloudflare.com/workers/static-assets/direct-upload/
interface Call { at: string; auth: string; form: FormData | null; json: any }
const whole = async (request: IncomingMessage) => { const parts: Buffer[] = []; for await (const part of request) parts.push(part as Buffer); return Buffer.concat(parts); };
/** Answers as the page says. `has` are hashes it holds already; `spoil` may answer a call in its own way. */
async function cloud(t: { after: (f: () => void) => void }, spoil: (call: Call) => [status: number, body: unknown] | undefined = () => undefined, hasAll = false) {
  const calls: Call[] = []; let missing: string[] = [];
  const server = createServer(async (request, response) => {
    const body = await whole(request), type = request.headers["content-type"] ?? "", isForm = type.startsWith("multipart/form-data");
    const call: Call = { at: `${request.method} ${request.url}`, auth: request.headers.authorization ?? "", form: isForm ? await new Response(body, { headers: { "content-type": type } }).formData() : null, json: isForm ? null : JSON.parse(body.toString()) }; calls.push(call);
    const answer = (): [number, unknown] => {
      if (call.at.endsWith("/assets-upload-session")) { missing = hasAll ? [] : Object.values(call.json.manifest as Record<string, { hash: string }>).map(({ hash }) => hash); return [200, { success: true, result: { jwt: hasAll ? "done" : "upload", buckets: hasAll ? [] : [missing.slice(0, 4), missing.slice(4)] } }]; }
      if (call.at.includes("/assets/upload")) { missing = missing.filter((hash) => !call.form!.has(hash)); return missing.length ? [202, { success: true, result: {} }] : [201, { success: true, result: { jwt: "done" } }]; }
      return [200, { success: true, result: { id: "x" } }];
    };
    const [status, text] = spoil(call) ?? answer(); response.writeHead(status, { "content-type": "application/json" }).end(typeof text === "string" ? text : JSON.stringify(text));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done)); t.after(() => { server.closeAllConnections(); server.close(); });
  return { api: `http://127.0.0.1:${(server.address() as { port: number }).port}`, calls };
}
const dist = (headers = HIDDEN, files: Record<string, string> = FILES) => tree({ ...files, _headers: headers });
const go = (api: string, over: Partial<Parameters<typeof send>[0]> = {}) => send({ dir: dist(), to: "trial", account: ACCOUNT, token: TOKEN, api, ...over });

test("every file goes up as built, then the version, then the address", async (t) => {
  const { api, calls } = await cloud(t); assert.equal(await go(api), Object.keys(FILES).length);
  const at = `/accounts/${ACCOUNT}/workers`, script = `${at}/scripts/pukapuka-trial`;
  assert.deepEqual(calls.map((call) => call.at), [`POST ${script}/assets-upload-session`, `POST ${at}/assets/upload?base64=true`, `POST ${at}/assets/upload?base64=true`, `PUT ${script}`, `POST ${script}/subdomain`]);
  assert.deepEqual(calls.map((call) => call.auth), [TOKEN, "upload", "upload", TOKEN, TOKEN].map((key) => `Bearer ${key}`));
  const manifest = calls[0]!.json.manifest as Record<string, { hash: string; size: number }>; assert.deepEqual(Object.keys(manifest).sort(), Object.keys(FILES).map((path) => `/${path}`).sort());
  const TYPES: Record<string, RegExp> = { html: /^text\/html; ?charset=utf-8$/, js: /^text\/javascript/, css: /^text\/css/, woff2: /^font\/woff2$/, svg: /^image\/svg\+xml$/ };
  for (const [path, text] of Object.entries(FILES)) {
    const { hash, size } = manifest[`/${path}`]!; assert.match(hash, /^[0-9a-f]{32}$/); assert.equal(size, Buffer.byteLength(text));
    const part = calls.slice(1, 3).map((call) => call.form!.get(hash)).find((one) => one !== null) as File; assert.equal(Buffer.from(await part.text(), "base64").toString(), text, path); assert.match(part.type, TYPES[path.split(".").at(-1)!]!, path);
  }
  const metadata = calls[3]!.form!.get("metadata")!; assert.deepEqual(JSON.parse(typeof metadata === "string" ? metadata : await metadata.text()), { assets: { jwt: "done", config: { html_handling: "auto-trailing-slash", not_found_handling: "404-page", _headers: HIDDEN } } });
  assert.deepEqual(calls[4]!.json, { enabled: true, previews_enabled: false });
});
test("the final site has a project of its own", async (t) => { const { api, calls } = await cloud(t); await go(api, { to: "final", dir: dist(OPEN) }); assert.ok(calls.some(({ at }) => at.endsWith("/scripts/pukapuka"))); assert.ok(calls.every(({ at }) => !at.includes("trial"))); });
test("when nothing changed no file goes up, and the version is made all the same", async (t) => { const { api, calls } = await cloud(t, undefined, true); await go(api); assert.equal(calls.length, 3); });
test("a trial that search engines may list is not sent, nor a final site that hides", async (t) => {
  const { api, calls } = await cloud(t); await assert.rejects(go(api, { dir: dist(OPEN) }), /search engines/); await assert.rejects(go(api, { to: "final" }), /search engines/); assert.equal(calls.length, 0);
});
test("without its settings, a build or a known kind of file, nothing is asked", async (t) => {
  const { api, calls } = await cloud(t);
  for (const [over, finding] of [[{ token: void 0 }, /CLOUDFLARE_API_TOKEN/], [{ token: "" }, /CLOUDFLARE_API_TOKEN/], [{ account: undefined }, /CLOUDFLARE_ACCOUNT_ID/], [{ account: "../x" }, /CLOUDFLARE_ACCOUNT_ID/], [{ to: "" }, /DEPLOY_TO/], [{ to: "other" }, /DEPLOY_TO/], [{ dir: "no/such/folder" }, /no built site/], [{ dir: tree(FILES) }, /no built site/], [{ dir: dist(HIDDEN, { "index.html": "x" }) }, /404\.html/], [{ dir: dist(HIDDEN, { ...FILES, ".env": "x" }) }, /begins with a dot/], [{ dir: dist(HIDDEN, { ...FILES, "en/.git/config.txt": "x" }) }, /begins with a dot/], [{ dir: dist(HIDDEN, { ...FILES, "a.exe": "x" }) }, /a\.exe/]] as const) await assert.rejects(go(api, over), finding);
  assert.equal(calls.length, 0);
});
test("a refusal or half an answer at any step ends the run, before a new version if the files are not up, and no message holds a key", async (t) => {
  const bad = { success: false, errors: [{ code: 10000, message: `no right for ${ACCOUNT}` }], result: null };
  for (const step of ["assets-upload-session", "assets/upload", "PUT", "subdomain"]) for (const answer of [[403, bad], [200, bad], [500, "<html>"], [200, { success: true }]] as [number, unknown][]) {
    if (["PUT", "subdomain"].includes(step) && answer[1] !== bad && answer[0] === 200) continue; // their result is not needed
    const { api, calls } = await cloud(t, (call) => (call.at.includes(step) ? answer : undefined));
    const error = await go(api).then(() => assert.fail(`${step} ${answer[0]}: passed`), (e: Error) => e), said = `${error.message} ${error.stack}`; assert.ok(!(error instanceof assert.AssertionError), error.message);
    for (const key of [TOKEN, ACCOUNT]) assert.ok(!said.includes(key), `${step}: ${said}`); if (answer[0] === 403) assert.match(said, /403.*10000/);
    if (step.startsWith("assets")) assert.ok(!calls.some(({ at }) => at.startsWith("PUT")), step);
  }
});
test("a key for the upload that comes back in an error is hidden too", async (t) => {
  const key = ["up", "load", "key"].join("-"), { api } = await cloud(t, (call) => (call.at.endsWith("upload-session") ? [200, { success: true, result: { jwt: key, buckets: [[Object.values(call.json.manifest as Record<string, { hash: string }>)[0]!.hash]] } }] : [403, { success: false, errors: [{ code: 1, message: `bad ${key}` }] }]));
  await assert.rejects(go(api), (error: Error) => { assert.ok(!error.message.includes(key), error.message); assert.match(error.message, /403/); return true; });
});
test("a failure once the version was asked for says that it may be live; one before says that it is not", async (t) => {
  for (const [step, says] of [["upload-session", /site is as it was/], ["assets/upload", /site is as it was/], ["PUT", /may be live/], ["subdomain", /may be live/]] as const) { const { api } = await cloud(t, (call) => (call.at.includes(step) ? [500, "x"] : undefined)); await assert.rejects(go(api), says, step); }
});
test("the program that holds the token loads nothing but Node and our own files", () => {
  const seen = new Set<string>(), read = (path: string): void => { if (seen.has(path)) return; seen.add(path); for (const [, from] of readFileSync(path, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) { if (from!.startsWith("node:")) continue; assert.match(from!, /^\.{1,2}\//, `${path}: ${from}`); read(join(dirname(path), from!)); } };
  for (const path of ["scripts/deploy.ts", "scripts/deploy-gate.ts", "scripts/check-live.ts"]) read(path); assert.ok(seen.has("scripts/report.ts"));
});

// ---- The workflow
const daily = readFileSync(".github/workflows/daily.yml", "utf8"), plan = parse(daily), change = (from: string | RegExp, to: string) => { const at = daily.indexOf("  deploy:\n"), text = daily.slice(0, at) + daily.slice(at).replace(from, to); assert.notEqual(text, daily, String(from)); return checkWorkflow(text).join("\n"); };
test("one job holds the token: behind the environment, after the checks, with nothing installed", () => {
  assert.deepEqual(checkWorkflow(daily), []); const { deploy, build, live } = plan.jobs;
  assert.equal(deploy.environment, "site"); assert.match(deploy.if, /needs\.build\.result == 'success'.*outputs\.to != ''/); assert.deepEqual(deploy.permissions, { contents: "read" });
  assert.deepEqual(deploy.steps.map((step: any) => step.run).filter(Boolean), ["node scripts/deploy.ts dist"]);
  for (const job of [build, live, plan.jobs.data]) assert.doesNotMatch(JSON.stringify(job), /secrets/); assert.equal(daily.match(/secrets\./g)!.length, 2);
  assert.match(build.steps.at(-1).uses, /upload-artifact/); assert.equal(build.steps.at(-1).if, "steps.gate.outputs.to != ''");
});
test("any other shape of it is refused", () => {
  for (const [from, to] of [["environment: site", "environment: other"], [/ {4}environment: site\n/, ""], [/ {4}if: .*\n/, ""], ["needs: build", "needs: data"], ["contents: read", "contents: write"], ["- run: node scripts/deploy.ts", "- run: npm ci\n      - run: node scripts/deploy.ts"], ["scripts/deploy.ts dist", "scripts/deploy.ts dist; env"], [/download-artifact@\w+/, `download-artifact@${"0".repeat(40)}`], ["name: site\n", "name: other\n"]] as const) assert.match(change(from, to), /deploy/, String(from));
  assert.match(change("  live:\n", "  second:\n    runs-on: ubuntu-24.04\n    permissions: {}\n    steps:\n      - run: node x\n        env:\n          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}\n  live:\n"), /secret/);
});
/** The workflow with one change in the job that builds; every one of these would send something nobody checked. */
const built = (from: string | RegExp, to: string) => { const at = daily.indexOf("  build:\n"), text = daily.slice(0, at) + daily.slice(at).replace(from, to); assert.notEqual(text, daily, String(from)); return text; };
const LAST = "      - if: steps.gate.outputs.to != ''\n        uses:", RELEASE = /      - if: steps\.gate\.outputs\.to != ''\n        env:\n(?: {10}.*\n)+        run: node scripts\/check-release\.ts\n/;
const strip = "      - run: sed -i /X-Robots-Tag/d dist/_headers\n";
test("a build that skips the switch or a check may not be sent", () => {
  const without = [/ {6}- id: gate\n(?: {8}.*\n)+/, RELEASE, / {6}- run: npm run check\n/, ...["npm run build", "node scripts\\/scan-tree\\.ts dist", "node scripts\\/check-links\\.ts dist", "npm run test:dist"].map((run) => new RegExp(` {6}- run: ${run}\\n(?: {8}.*\\n)*`))];
  for (const from of without) assert.match(checkWorkflow(built(from, "")).join(), /build.*sent/, String(from));
});
test("nothing goes to either project without the release check, whatever is changed in the workflow", () => {
  const both = built("to: ${{ steps.gate.outputs.to }}", "to: final"), wrong: Record<string, string> = {
    "the reviewer's: the way out is fixed, and the site no longer hides": both.replace(LAST, strip + LAST), "the way out is fixed": both, "a step between the build and the hand-over": built(LAST, strip + LAST),
    "the check runs for the final site only": built(/if: steps\.gate\.outputs\.to != ''\n {8}env/, "if: steps.gate.outputs.to == 'final'\n        env"), "the check may fail": built("node scripts/check-release.ts", "node scripts/check-release.ts || true"),
    "the check is told another way out": built(/DEPLOY_TO: \$\{\{ steps\.gate.*/, "DEPLOY_TO: trial"), "the switch gets a fixed answer": built("DEPLOY_TO: ${{ vars.DEPLOY_TO }}", "DEPLOY_TO: final"), "the output comes from another step": built("steps.gate.outputs.to }}", "steps.run.outputs.changed }}"),
    "other files are handed over": built("path: dist", "path: public"), "a step goes before the check and changes it": built("      - run: npm run build", "      - run: echo > scripts/check-release.ts\n      - run: npm run build"),
  };
  for (const [what, text] of Object.entries(wrong)) assert.match(checkWorkflow(text).join(), /build.*sent/, what);
});
test("no other job may hand over files", () => {
  const upload = daily.slice(daily.indexOf(LAST), daily.indexOf("  # The only job that holds the token")).replace(/ {6}- if: .*\n {8}uses/, "      - uses");
  assert.match(checkWorkflow(daily.trimEnd() + "\n" + upload).join(), /live: step 5: only the job build may hand over files/);
});
test("a trial needs the release check as well, all but the address", () => {
  const run = (DEPLOY_TO: string) => spawnSync(process.execPath, ["scripts/check-release.ts"], { encoding: "utf8", env: { PATH: process.env.PATH, DEPLOY_TO } }).stderr;
  assert.match(run("final"), /SITE_ADDRESS/); assert.match(run(""), /SITE_ADDRESS/); assert.doesNotMatch(run("trial"), /SITE_ADDRESS/); const but = (text: string) => text.split("\n").filter((line) => !line.includes("SITE_ADDRESS")); assert.deepEqual(but(run("trial")), but(run("final")));
});

// ---- What must not stand in a file
test("the scan finds an account's number, its part of the address, a session's cookie and a token of Cloudflare's", () => {
  const cookie = ["Coo", "kie"].join(""), values = [`account: ${ACCOUNT}`, `/accounts/${ACCOUNT}/workers`, `https://dash.cloudflare.com/${ACCOUNT}`, TOKEN, "aB3_dE6-".repeat(5), HERE, `some-part.${HOST}`,
    `${cookie}: ${["vses2", "ab12cd34-9"].join("=")}`, `Set-${cookie}: id=ab12cd34e; Path=/`, ["document.", cookie.toLowerCase(), " = ", JSON.stringify(["sid", "ab12cd34e"].join("="))].join(""), ["CF_Author", "ization=ab12cd34ef"].join(""), ["user_ses", "sion=ab12cd34ef"].join(""), [["ey", "JhbGciOi"].join(""), "eyJzdWIi", "c2lnbmF0"].join(".")];
  for (const value of values) assert.equal(scanTree(tree({ "a.txt": `x ${value} y` })).length, 1, value);
  for (const fine of ["a cookie: none is set", "it sets no cookie, so no banner", "https://:version.:subdomain.workers.dev/*", "https://pukapuka.<your part>.workers.dev", "ends in .workers.dev"]) assert.deepEqual(scanTree(tree({ "a.txt": fine })), [], fine);
});
test("the final site may name its own address in its pages, and no other", () => {
  const scan = (text: string, own: string) => spawnSync(process.execPath, ["scripts/scan-tree.ts", tree({ "en/index.html": text })], { encoding: "utf8", env: { PATH: process.env.PATH, SITE_ADDRESS: own } }).status;
  assert.equal(scan(`<a href="${HERE}/en/">`, HERE), 0); assert.equal(scan(`<a href="${HERE}/en/">`, ""), 1); assert.equal(scan(`<a href="https://pukapuka.other.${HOST}/">`, HERE), 1);
});
