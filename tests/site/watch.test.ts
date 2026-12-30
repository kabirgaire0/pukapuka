// The alerts, the links and the look at the live site (seventh slice, task L4). Nothing here leaves this machine.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { brokenInside, outsideLinks, tryOutside } from "../../scripts/check-links.ts";
import { lookAtSite } from "../../scripts/check-live.ts";
import { runAlerts, silentOffices } from "../../scripts/watch.ts";
import { headersFor } from "../../src/lib/site.ts";

const tree = (files: Record<string, string>): string => {
  const dir = mkdtempSync(join(tmpdir(), "watch-"));
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); }
  return dir;
};

// ---- No run for 24 hours
const NOW = new Date("2027-01-10T11:47:00Z");
const github = (body: unknown, status = 200) => {
  const asked: string[] = [], answer = async (url: string) => { asked.push(String(url)); return Response.json(body, { status }); };
  return { asked, fetch: answer as unknown as typeof fetch };
};
const run = (created_at: string, more = {}) => ({ created_at, conclusion: "success", event: "schedule", ...more });
test("a scheduled run that went well within 24 hours is no alert, an older one is", async () => {
  for (const [created, alerts] of [["2027-01-10T03:37:00Z", 0], ["2027-01-09T21:17:00Z", 0], ["2027-01-09T11:47:00Z", 0], ["2027-01-09T10:46:00Z", 1], ["2027-01-09T03:37:00Z", 1]] as const)
    assert.equal((await runAlerts("someone/site", NOW, github({ workflow_runs: [run(created)] }).fetch)).length, alerts, created);
});
test("a run by hand, a failed run or a time that is none does not count, and no run at all is an alert", async () => {
  for (const runs of [[], [run("2027-01-10T01:00:00Z", { event: "workflow_dispatch" })], [run("2027-01-10T01:00:00Z", { conclusion: "failure" })], [run("soon")], [run("2027-02-10T01:00:00Z")], [null]])
    assert.match((await runAlerts("someone/site", NOW, github({ workflow_runs: runs }).fetch)).join(), /no scheduled run/, JSON.stringify(runs));
});
test("when GitHub does not answer as expected, that is an alert, not silence", async () => {
  for (const { fetch } of [github({ workflow_runs: [run("2027-01-10T01:00:00Z")] }, 403), github({}, 404), github({}), github("x"), { fetch: (async () => { throw new TypeError("fetch failed"); }) as typeof globalThis.fetch }]) assert.equal((await runAlerts("someone/site", NOW, fetch)).length, 1);
  for (const name of [undefined, "", "site", "a/b/c", "a/../b"]) assert.match((await runAlerts(name, NOW, github({}).fetch)).join(), /GITHUB_REPOSITORY/, String(name));
});
test("an office that gave no answer for more than a week is an alert, and so is a file that cannot say so", () => {
  const silent = (no_answer: unknown) => silentOffices({ no_answer }, NOW);
  assert.deepEqual(silent([]), []); assert.deepEqual(silent([{ source: "BLS", since: "2027-01-03" }]), []);
  assert.match(silent([{ source: "BLS", since: "2027-01-02" }]).join(), /^BLS has given no answer since 2027-01-02/);
  for (const bad of [undefined, null, "", {}, [null], [{ source: "BLS" }], [{ source: "BLS", since: "soon" }], [{ since: "2027-01-10" }]]) assert.equal(silent(bad).length, 1, JSON.stringify(bad));
  for (const bad of [null, [], "x"]) assert.equal(silentOffices(bad, NOW).length, 1);
});
test("GitHub is asked once, for the daily job on main", async () => {
  const { asked, fetch } = github({ workflow_runs: [] }); await runAlerts("someone/site", NOW, fetch);
  assert.deepEqual(asked, ["https://api.github.com/repos/someone/site/actions/workflows/daily.yml/runs?branch=main&event=schedule&status=success&per_page=1"]);
});

// ---- Links
const page = (body: string) => `<!DOCTYPE html><html><body>${body}</body></html>`;
test("links inside the site: files, folders, parts of a page, pictures and the site's own full address", () => {
  const good = { "index.html": page('<a href="/en/">a</a><a href="/en/#eggs">b</a><img src="/x.png"><a href="#top" id="top">c</a><a href="https://example.com/x.png">d</a><a href="https://other.example/">e</a><a href="/en/?a=1&amp;b=2#eggs">f</a>'), "en/index.html": page('<h2 id="eggs">E</h2><a href="../x.png">g</a><a href="mailto:a">h</a>'), "x.png": "x" };
  assert.deepEqual(brokenInside(tree(good), "https://example.com"), []);
  for (const bad of ['<a href="/fr/">x</a>', '<a href="/en">x</a>', '<a href="/en/#milk">x</a>', '<a href="#none">x</a>', "<img src='/y.png'>", '<a href="https://example.com/fr/">x</a>', '<meta property="og:image" content="https://example.com/y.png">', '<link rel="canonical" href="https://example.com/fr/">', '<a href="">x</a>'])
    assert.equal(brokenInside(tree({ ...good, "ja/index.html": page(bad) }), "https://example.com").length, 1, bad);
  assert.match(brokenInside(tree({ "a.txt": "x" }), "").join(), /no page/);
});
test("the links of the pay form carry their entry behind the #, which is no part of a page", () => assert.deepEqual(brokenInside(tree({ "index.html": page('<a href="/#pay=1&amp;per=year">x</a>') }), ""), []));
test("outside links: once each, 404 and 410 are broken, a refusal is not checked and that host is left alone", async () => {
  const links = outsideLinks(tree({ "index.html": page('<a href="https://a.example/1?x=1&amp;y=2">a</a><a href="https://a.example/1?x=1&amp;y=2">a</a><a href="https://a.example/2">b</a><a href="https://b.example/1#p">c</a><a href="https://b.example/2">d</a><a href="https://example.com/">own</a><a href="/">in</a>') }), "https://example.com");
  assert.deepEqual(links, ["https://a.example/1?x=1&y=2", "https://a.example/2", "https://b.example/1", "https://b.example/2"]);
  const asked: string[] = [], waits: number[] = [];
  const answer = (async (url: string) => { asked.push(url); return new Response("x", { status: url.includes("b.example") ? 403 : url.endsWith("2") && !url.includes("?") ? 404 : 200 }); }) as unknown as typeof fetch;
  const { broken, not, fine } = await tryOutside(links, answer, async (ms) => { waits.push(ms); });
  assert.deepEqual(asked, links.slice(0, 3)); assert.equal(waits.length, 2); assert.ok(waits.every((ms) => ms >= 1000));
  assert.match(broken.join(), /^https:\/\/a\.example\/2: HTTP 404$/); assert.equal(not.length, 2); assert.equal(fine, 1);
  const many = Array.from({ length: 8 }, (_, i) => `https://c.example/${i}`), some = await tryOutside(many, (async () => new Response("x")) as typeof fetch, async () => {});
  assert.deepEqual([some.fine, some.not.length], [5, 3]);
});

// ---- After a deploy
const RULES = headersFor(readFileSync("public/_headers", "utf8"), "https://example.com");
const LOST = page('<meta name="robots" content="noindex">sunk'), BUILT = { "_headers": RULES, "404.html": LOST, "index.html": page("home"), "en/index.html": page("en"), "_astro/a.js": "let a;", "x.png": "x" };
type Spoil = (path: string, answer: { status: number; headers: Record<string, string>; body: string }) => void;
/** A host as we expect it: every file under its address, with the headers of the first rule. */
async function host(t: TestContext, spoil: Spoil = () => {}): Promise<string> {
  const headers = Object.fromEntries(RULES.split("\n\n")[0]!.split("\n").slice(1).filter(Boolean).map((line) => { const at = line.indexOf(":"); return [line.slice(0, at).trim(), line.slice(at + 1).trim()]; }));
  const server = createServer((request, response) => {
    const path = request.url!.slice(1), file = path === "" || path.endsWith("/") ? `${path}index.html` : path, body = (BUILT as Record<string, string>)[file];
    const answer = { status: body === undefined || file === "_headers" ? 404 : file === "404.html" ? 307 : 200, headers: { ...headers }, body: file === "_headers" ? LOST : body ?? LOST };
    spoil(file, answer); response.writeHead(answer.status, answer.headers).end(answer.body);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done)); t.after(() => { server.close(); });
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}
const hidden: Spoil = (_, answer) => { answer.headers["X-Robots-Tag"] = "noindex"; };
test("an address that is not there answers 404 with our own page", async (t) => {
  assert.match((await lookAtSite(await host(t, (_, a) => { if (a.status === 404) a.body = "nothing"; }), tree(BUILT))).join(), /does not exist: is not our 404\.html/);
  assert.match((await lookAtSite(await host(t, (_, a) => { if (a.status === 404) a.status = 200; }), tree(BUILT))).join(), /does not exist: HTTP 200, not 404/);
});
test("a trial must hide on every page, and has no finding when it does", async (t) => {
  const trial = tree({ ...BUILT, _headers: readFileSync("public/_headers", "utf8") }), stays: Spoil = (_, answer) => { answer.headers["X-Robots-Tag"] = "noindex, nofollow"; };
  assert.deepEqual(await lookAtSite(await host(t, stays), trial, undefined, true), []); assert.match((await lookAtSite(await host(t), trial, undefined, true)).join(), /x-robots-tag is null/); assert.match((await lookAtSite(await host(t), tree(BUILT), undefined, true)).join(), /not built to hide/);
});
test("a site that is served as it was built has no finding, nor has a second address that stays hidden", async (t) => {
  assert.deepEqual(await lookAtSite(await host(t), tree(BUILT), await host(t, hidden)), []);
  assert.deepEqual(await lookAtSite(await host(t), tree(BUILT)), []);
});
test("what can go wrong with a deploy is found", async (t) => {
  const faults: [string, Spoil, RegExp][] = [
    ["a header is missing", (_, a) => { delete a.headers["Content-Security-Policy"]; }, /content-security-policy/i], ["a header on one file only", (file, a) => { if (file === "_astro/a.js") delete a.headers["X-Content-Type-Options"]; }, /_astro\/a\.js.*nosniff/],
    ["a weaker policy", (_, a) => { a.headers["Content-Security-Policy"] += " https:"; }, /content-security-policy/i], ["still hidden by the header", hidden, /x-robots-tag/i], ["an older build", (file, a) => { if (file === "en/index.html") a.body = "old"; }, /\/en\/: is not the file/],
    ["a page is missing", (file, a) => { if (file === "en/index.html") a.status = 404; }, /\/en\/: HTTP 404/], ["everything is a page", (_, a) => { a.status = 200; }, /that does not exist/], ["a redirect", (file, a) => { if (file === "x.png") { a.status = 302; a.headers.Location = "/"; } }, /x\.png: HTTP 302/],
  ];
  for (const [what, spoil, finding] of faults) assert.match((await lookAtSite(await host(t, spoil), tree(BUILT))).join("\n"), finding, what);
});
test("noindex in the page itself, a build without an address, and an open second address are found", async (t) => {
  const meta = page('<meta name="robots" content="noindex, nofollow">'), dir = tree({ ...BUILT, "en/index.html": meta });
  assert.match((await lookAtSite(await host(t, (file, a) => { if (file === "en/index.html") a.body = meta; }), dir)).join(), /\/en\/: asks search engines to stay away/);
  assert.match((await lookAtSite(await host(t), tree({ ...BUILT, _headers: readFileSync("public/_headers", "utf8") }))).join(), /built without an address/);
  assert.match((await lookAtSite(await host(t), tree(BUILT), await host(t))).join(), /second address.*noindex/);
});
test("no answer, an empty build and an address that is not https are findings, not passes", async (t) => {
  assert.notDeepEqual(await lookAtSite("http://127.0.0.1:1", tree(BUILT)), []); assert.notDeepEqual(await lookAtSite(await host(t), tree({ _headers: RULES })), []);
  for (const address of ["", "http://example.com", "example.com"]) assert.match((await lookAtSite(address, tree(BUILT))).join(), /address/, address);
});
