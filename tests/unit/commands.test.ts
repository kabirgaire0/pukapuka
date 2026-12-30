// Node ends with code 0 when a test command's pattern fits no file: a folder that got lost, or that
// .gitignore leaves out by mistake, would look like a pass. tests/site/guards.test.ts asks the same,
// so that neither suite can go missing alone.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";

const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
for (const name of ["test", "test:site", "test:dist"]) {
  test(`npm run ${name} finds its files`, () => {
    const pattern = /^node --test "([^"]+)"$/.exec(scripts[name])?.[1] ?? "";
    assert.ok(globSync(pattern).length > 0, `${scripts[name]} fits no file`);
  });
}
