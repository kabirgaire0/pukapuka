// pipeline/README.md says what a person does when the run stops. Its table quotes our messages:
// each quoted part must stand in the code, or the reader looks for words that no longer come.
import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync } from "node:fs";
import { test } from "node:test";

const code = globSync("pipeline/**/*.ts").map((path) => readFileSync(path, "utf8")).join("\n");
const rows = readFileSync("pipeline/README.md", "utf8").split("\n").filter((line) => line.startsWith("| ")).slice(1).map((line) => line.split("|")[1] ?? "");
/** "HTTP …" is quoted with … where the message holds a value; the system's own codes, such as EACCES, are not ours. */
const quoted = rows.flatMap((cell) => [...cell.matchAll(/`([^`]+)`/g)].map(([, words = ""]) => words)).filter((words) => !/^E[A-Z]+$/.test(words));

test("every message the README quotes is one of ours", () => {
  assert.ok(quoted.length > 20, `${quoted.length} messages found in the table`);
  for (const words of quoted) for (const part of words.split("…").map((p) => p.trim()).filter((p) => /[a-z]/i.test(p))) assert.ok(code.includes(part), `${words}: ${part}`);
});
test("the messages a person is likely to meet have their row", () => {
  for (const words of ["no full answer from", "is empty", "BLS says", "is not as we know it", "the page is not a listing", "a month that has not come yet", "the answer lacks the first month", "no longer applies"]) assert.ok(quoted.some((q) => q.includes(words)), words);
  assert.ok(rows.length === 0 || !readFileSync("pipeline/README.md", "utf8").includes("raise `max_step`"), "nobody raises max_step any more");
  assert.match(rows.at(-1) ?? "", /anything else/i);
});

// README.md at the top is what a stranger reads first: every file it links to must be there.
test("the README at the top is short, and its links lead to files", () => {
  const text = readFileSync("README.md", "utf8"), links = [...text.matchAll(/\]\(([^)#]+)\)/g)].map(([, to = ""]) => to).filter((to) => !to.startsWith("https://"));
  assert.ok(text.trimEnd().split("\n").length <= 90);
  assert.ok(links.length > 8, `${links.length} links`);
  for (const to of links) assert.ok(existsSync(to), to);
});
