// The harness itself: what it must do for the other tests here to be worth something.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { launch, serve } from "./browser.ts";

const dir = mkdtempSync(join(tmpdir(), "browser-harness-"));
let site: Awaited<ReturnType<typeof serve>>;
before(async () => {
  writeFileSync(join(dir, "_headers"), "/*\n  Content-Security-Policy: default-src 'none'; script-src 'self'\n");
  writeFileSync(join(dir, "index.html"), '<!DOCTYPE html><title>t</title><p>as built</p><script src="/a.js"></script>');
  writeFileSync(join(dir, "a.js"), 'document.querySelector("p").textContent = "changed by the script";');
  site = await serve(dir, join(dir, "_headers"));
});
after(() => { site?.close(); rmSync(dir, { recursive: true, force: true }); });

for (const [scripts, words] of [[true, "changed by the script"], [false, "as built"]] as const) {
  test(`a page opens with scripts ${scripts ? "on" : "off"}`, { timeout: 30_000 }, async () => {
    const browser = await launch();
    try {
      const page = await browser.open(`${site.origin}/`, { width: 390, height: 844, scripts });
      assert.equal(await page.evaluate(`document.querySelector("p").textContent`), words);
    } finally { await browser.close(); }
  });
}

for (const [how, end] of [["ends without closing it", "process.exit()"], ["is killed", "process.kill(process.pid, 'SIGKILL')"]]) {
  test(`Chrome goes when the program that started it ${how}`, { timeout: 60_000 }, async () => {
    const code = `const { launch } = await import(${JSON.stringify(new URL("./browser.ts", import.meta.url).href)}); const { pid } = await launch(); process.stdout.write(String(pid), () => ${end});`;
    const program = spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: ["ignore", "pipe", "inherit"] });
    let said = "";
    program.stdout.on("data", (piece) => { said += piece; });
    await once(program, "close");
    const pid = Number(said);
    assert.ok(pid > 0, "Chrome was started");
    const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
    for (let i = 0; i < 200 && alive(); i++) await sleep(100);
    const left = alive();
    if (left) process.kill(pid); // ours: the number comes from launch()
    assert.equal(left, false, "Chrome still runs after 20 seconds");
  });
}
