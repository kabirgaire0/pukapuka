// The day of new prices, played through with the real run on a copy of data/. The offices' answers are made from
// data/ itself, with a December put on top; nothing here opens a connection.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Month, Point } from "../../pipeline/contract.ts";
import { CPI_SERIES } from "../../pipeline/cpi-list.ts";
import { NoAnswer } from "../../pipeline/http.ts";
import { run, type Sources } from "../../pipeline/run.ts";
import { SERIES } from "../../pipeline/series-list.ts";

const RELEASE = new Date("2027-01-22T03:37:00Z"), NEW = "2026-12", folders: string[] = [];
after(() => { for (const one of folders) rmSync(one, { recursive: true, force: true }); });
const folder = (what: string) => { const dir = mkdtempSync(join(tmpdir(), `${what}-`)); folders.push(dir); return dir; };
const json = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, name), "utf8")), stored = (id: string, dir = "data"): Point[] => json(dir, `series/${id}.json`).points;
const copyOfData = () => { const dir = folder("data"); cpSync("data", dir, { recursive: true }); return dir; };
/** What data/ holds, and `by` times the newest figure as December's, where the series ends in November. */
const withDecember = (points: Point[], by = 1): Point[] => (points.at(-1)![0] === "2026-11" ? [...points, [NEW, Number((points.at(-1)![1]! * by).toFixed(4))]] : points);
const find = (via: string, key: string) => SERIES.find(({ fetch }) => fetch.via === via && Object.values(fetch).includes(key))!.id;
const rice = SERIES.find(({ id }) => id === "jp.rps.tokyo.rice")!, riceCode = (rice.fetch as { itemCode: string }).itemCode;
const set = (points: Point[], month: Month, value: number): Point[] => points.map((point): Point => (point[0] === month ? [month, value] : point));
/** The offices on that day; `more` puts one of them out of order. */
const offices = (more: Partial<Sources> = {}): Sources => ({
  bls: async (ids) => new Map(ids.map((id) => [id, withDecember(stored(find("bls", id)))])),
  tokyo: async (code, from, to) => withDecember(stored(find("estat-rps", code)), code === riceCode ? 0.99 : 1).map(([m, v]): Point => [m, v === null ? v : Math.round(v)]).filter(([month]) => month >= from && month <= to),
  boj: async (code, from) => withDecember(stored(find("boj", code))).filter(([month]) => month >= from),
  cpi: async () => new Map(CPI_SERIES.map(({ code }) => [code, withDecember(stored(find("cpi", code)))])),
  ...more,
});
/** Months and values, without the marks. */
const values = (id: string) => new Map(stored(id).map(([month, value]): [Month, number | null] => [month, value]));
const last = (id: string, dir: string) => stored(id, dir).at(-1)![0], JAPAN = SERIES.filter(({ fetch }) => fetch.via !== "bls"), US = SERIES.filter(({ fetch }) => fetch.via === "bls");

test("when the US office refuses, Japan's new prices come in, the US ones stay as they were, and the run says so", async () => {
  const dir = copyOfData(), result = await run(dir, offices({ bls: async () => { throw new NoAnswer("BLS refused: the daily limit\n100% used"); } }), RELEASE);
  for (const { id } of JAPAN.filter(({ id }) => stored(id).at(-1)![0] === "2026-11")) assert.equal(last(id, dir), NEW, id);
  for (const { id } of US) assert.deepEqual(json(dir, `series/${id}.json`), json("data", `series/${id}.json`), id);
  assert.equal(result.warnings.length, 1); assert.match(result.warnings[0]!, /BLS refused/);
  const again = await run(dir, offices(), RELEASE); assert.deepEqual(again.warnings, []); for (const { id } of US) assert.equal(last(id, dir), last(id, "data") === "2026-11" ? NEW : last(id, "data"), id); // made up for by the next run
});
test("a refusal of a Japanese office still stops the run, and so does a US answer that is wrong; nothing is written", async () => {
  { const dir = copyOfData(); await assert.rejects(run(dir, offices({ bls: async () => { throw new Error("a figure is no number"); } }), RELEASE), /no number/); for (const { id } of SERIES) assert.deepEqual(stored(id, dir), stored(id), id); }
  for (const name of ["tokyo", "boj", "cpi"] as const) { const dir = copyOfData(); await assert.rejects(run(dir, offices({ [name]: async () => { throw new NoAnswer("refused"); } }), RELEASE), /refused/); for (const { id } of SERIES) assert.deepEqual(stored(id, dir), stored(id), id); }
});
test("a corrected price of rice within the last twelve months comes in with the new prices, and is listed", async () => {
  const month = "2026-06", was = values(rice.id).get(month)!, now = was + 25, dir = copyOfData(), tokyo = offices().tokyo;
  await run(dir, offices({ tokyo: async (code, from, to) => (code === riceCode ? set(await tokyo(code, from, to), month, now) : tokyo(code, from, to)) }), RELEASE);
  assert.equal(stored(rice.id, dir).find(([one]) => one === month)![1], now);
  assert.deepEqual(json(dir, "corrections.json").corrections, [{ kind: "figure", series: rice.id, month, from: was, to: now, noticed: "2027-01-22" }]);
});
test("a December in which rice falls from a month near its peak: the headlines add where it stands against 2019", async () => {
  const at = values(rice.id), before = at.get("2025-12")!, peak = Math.max(...[...at.values()].map((value) => value ?? 0)); assert.ok(before < peak && before > peak * 0.95); // else this test shows nothing
  const app = folder("december"); for (const name of ["src", "public", "pipeline", "scripts", "data", "astro.config.mjs", "package.json", "tsconfig.json"]) cpSync(name, join(app, name), { recursive: true });
  symlinkSync(resolve("node_modules"), join(app, "node_modules")); await run(join(app, "data"), offices(), RELEASE);
  execFileSync(process.execPath, [resolve("node_modules/astro/bin/astro.mjs"), "build"], { cwd: app, env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" }, stdio: "pipe" });
  const says = (path: string, tag: string) => [...readFileSync(join(app, "dist", path, "index.html"), "utf8").matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "g"))].map(([, html]) => html!.replace(/<[^>]+>/g, "").replaceAll("&#39;", "'"));
  const now = stored(rice.id, join(app, "data")).at(-1)![1]!, year = [...at].filter(([month]) => month.startsWith("2019")).map(([, value]) => value!), over = Math.round((now / (year.reduce((a, b) => a + b) / year.length) - 1) * 100), fall = Math.round((1 - now / before) * 100);
  for (const [path, tag] of [["", "h1"], [`reports/${NEW}/`, "h2"]] as const) {
    assert.ok(says(`en/${path}`, tag).some((one) => /rice/i.test(one) && one.includes(`${fall}%`) && one.includes(`still ${over}% above 2019`) && !one.includes("peak")), `en/${path}: ${says(`en/${path}`, tag).join(" | ")}`);
    assert.ok(says(`ja/${path}`, tag).some((one) => one.includes("お米") && one.includes(`${fall}%`) && one.includes(`2019年より${over}%高い`) && !one.includes("ピーク")), `ja/${path}: ${says(`ja/${path}`, tag).join(" | ")}`);
  }
});
