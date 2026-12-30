// The files under data/, as they are stored. The run checks what it writes; this test checks what the build will read,
// so that a file changed by hand or by a faulty merge is refused before a page is made from it.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { RegistryFile, SeriesFile } from "../../pipeline/contract.ts";
import { toText } from "../../pipeline/json.ts";
import { SERIES } from "../../pipeline/series-list.ts";
import { THINGS, thingFile } from "../../pipeline/thing-list.ts";
import { validateBuild, validateCorrections, validateCpi, validateRegistry, validateSeed, validateSeries, validateSpending, validateThing } from "../../pipeline/validate.ts";

const DATA = "data";
const files = readdirSync(DATA, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name).slice(DATA.length + 1)).filter((name) => !name.endsWith(".DS_Store")).sort();
const read = (name: string): any => JSON.parse(readFileSync(join(DATA, name), "utf8"));
const registry = (): RegistryFile => read("registry.json");

/** What is wrong with a stored file; a file of no kind we know is wrong as well. */
function errorsIn(name: string): string[] {
  const file = read(name);
  if (name === "registry.json") return validateRegistry(file);
  if (name === "build.json") return validateBuild(file);
  if (name === "cpi.json") return validateCpi(file, registry().series.map((row) => row.id));
  if (name === "corrections.json") return validateCorrections(file);
  if (name === "spending.json") return validateSpending(file);
  const [, kind, id] = /^(series|things|seed)\/(.+)\.json$/.exec(name) ?? [];
  if (file.id !== id) return [`id: is ${file.id}`];
  if (kind === "seed") return validateSeed(file);
  if (kind === "things") return validateThing(file, registry());
  const def = SERIES.find((one) => one.id === id);
  return def ? validateSeries(file, def) : ["is not on our list of series"];
}

test("every file the pages need is there", () => {
  for (const name of ["registry.json", "build.json", "corrections.json", "cpi.json", "spending.json", ...THINGS.map(({ id }) => `things/${id}.json`), ...SERIES.map(({ id }) => `series/${id}.json`)]) assert.ok(files.includes(name), name);
});
for (const name of files) {
  test(`${name} passes its validator and has the form the run writes`, () => {
    assert.deepEqual(errorsIn(name), []);
    assert.equal(readFileSync(join(DATA, name), "utf8"), toText(read(name)));
  });
}
test("a thing holds the prices that its two series make", () => {
  const series = SERIES.map(({ id }) => read(`series/${id}.json`) as SeriesFile);
  for (const def of THINGS) assert.deepEqual(read(`things/${def.id}.json`), thingFile(def, series, registry().series.find(({ id }) => id === def.JP.series)!.events), def.id);
});
test("the registry has one row for each series on our list, in its order", () => assert.deepEqual(registry().series.map(({ id }) => id), SERIES.map(({ id }) => id)));
