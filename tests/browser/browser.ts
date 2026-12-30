// Drives the installed Chrome over its developer protocol, with nothing but Node: no package.
// Everything stays on this machine: a small server on 127.0.0.1 sends the built pages with the
// headers of public/_headers, and Chrome can resolve no other host.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Readable, Writable } from "node:stream";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const CHROMES = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"];
const PATIENCE_MS = 15_000;

/** The headers of public/_headers. One block for every path is all this reads; more is an error. */
export function readHeaders(text: string): [string, string][] {
  const [path, ...lines] = text.split("\n").filter((line) => line.trim() !== "");
  if (path !== "/*" || lines.some((line) => !/^\s+[\w-]+: ./.test(line))) throw new Error("_headers: expected one block, for /*");
  return lines.map((line) => { const at = line.indexOf(":"); return [line.slice(0, at).trim(), line.slice(at + 1).trim()]; });
}

export async function serve(dir: string, headersFile: string): Promise<{ origin: string; close(): void }> {
  const root = resolve(dir), headers = readHeaders(readFileSync(headersFile, "utf8"));
  const server = createServer((request, answer) => {
    for (const [name, value] of headers) answer.setHeader(name, value);
    const path = decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname);
    const file = join(root, path.endsWith("/") ? `${path}index.html` : path);
    if (!file.startsWith(root + sep) || !existsSync(file) || extname(file) === "") { const lost = join(root, "404.html"); answer.writeHead(404, { "content-type": "text/html; charset=utf-8" }).end(existsSync(lost) ? readFileSync(lost) : "not found"); return; } // as the host does
    answer.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close() { server.closeAllConnections(); server.close(); } };
}

type Params = Record<string, any>;
export interface Point { x: number; y: number }
export interface Page {
  /** Opens another address in the same tab, with everything the site has stored. */
  go(url: string): Promise<void>;
  /** Waits until an expression is true: after a click that leads to another page. */
  until(expression: string): Promise<void>;
  send(method: string, params?: Params): Promise<any>;
  /** The value of an expression in the page. An error in the page is an error here. */
  evaluate(expression: string): Promise<any>;
  /** Finger down at the first point, along the others, and up at the last. One point is a tap. On a wide screen it is the mouse. */
  touch(...path: Point[]): Promise<void>;
  /** The middle of what a selector finds first; an error when it cannot be seen or lies outside the screen. */
  middle(selector: string): Promise<Point>;
  press(key: keyof typeof KEYS): Promise<void>;
  /** Everything Chrome wrote to the console, uncaught errors and refused files included. */
  messages: string[];
  /** The address of every request the page made. */
  requests: string[];
  close(): Promise<void>;
}
const KEYS = { Tab: 9, Enter: 13, Escape: 27, PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
/** `languages`: what the browser asks for, as "ja,en". `calm`: the visitor wants less motion. */
export interface Screen { width: number; height: number; scripts?: boolean; languages?: string; calm?: boolean }
export interface Browser {
  pid: number;
  open(url: string, screen: Screen): Promise<Page>;
  close(): Promise<void>;
}

export async function launch(): Promise<Browser> {
  const program = CHROMES.find((path) => path !== undefined && existsSync(path));
  if (program === undefined) throw new Error("no Chrome found: set CHROME_PATH");
  const profile = mkdtempSync(join(tmpdir(), "browser-tests-"));
  const chrome = spawn(program, ["--headless", "--remote-debugging-pipe", `--user-data-dir=${profile}`, "--no-first-run", "--disable-extensions",
    "--disable-background-networking", "--disable-component-update", "--disable-sync", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "about:blank"], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
  let said = "";
  chrome.stderr!.on("data", (piece) => { said = (said + piece).slice(-500); });
  // "exit", not "close": that one waits for every pipe too, and on a busy machine one of them never ends.
  const gone = new Promise<void>((done) => { chrome.once("exit", () => done()); chrome.once("error", () => done()); });
  const forget = () => rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  // Commands and answers go through a pipe: when this program dies, however it dies, the pipe closes and Chrome ends by itself.
  const [commands, answers] = [chrome.stdio[3] as Writable, chrome.stdio[4] as Readable];
  const atExit = () => { chrome.kill("SIGKILL"); forget(); };
  process.once("exit", atExit);
  const cleanUp = async () => { chrome.kill(); await gone; for (const pipe of chrome.stdio) pipe?.destroy(); process.off("exit", atExit); forget(); };

  try {
    let last = 0;
    const waiting = new Map<number, { done(value: any): void; fail(error: Error): void }>();
    const listeners = new Map<string, (method: string, params: Params) => void>();
    const hear = (message: string) => {
      const { id, result, error, method, params, sessionId } = JSON.parse(message);
      if (id === undefined) { listeners.get(sessionId)?.(method, params); return; }
      if (error) waiting.get(id)?.fail(new Error(error.message)); else waiting.get(id)?.done(result);
      waiting.delete(id);
    };
    let rest = Buffer.alloc(0); // a message ends with a zero byte, and may come in pieces
    answers.on("data", (piece: Buffer) => {
      rest = Buffer.concat([rest, piece]);
      for (let end = rest.indexOf(0); end !== -1; end = rest.indexOf(0)) { const message = rest.toString("utf8", 0, end); rest = rest.subarray(end + 1); hear(message); }
    });
    commands.on("error", () => {}); // Chrome is gone: said below
    void gone.then(() => { for (const { fail } of waiting.values()) fail(new Error(`Chrome ended: ${said}`)); });
    const send = (method: string, params: Params = {}, sessionId?: string) => inTime(method, new Promise<any>((done, fail) => {
      waiting.set(++last, { done, fail });
      commands.write(`${JSON.stringify({ id: last, method, params, sessionId })}\0`);
    }));

    await send("Browser.getVersion"); // Chrome answers: it has started

    return {
      pid: chrome.pid!,
      async open(url, { width, height, scripts = true, languages, calm = false }) {
        const { browserContextId } = await send("Target.createBrowserContext"); // nothing carries over from another page
        const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
        const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
        const phone = width < 640;
        const page: Page = {
          messages: [], requests: [],
          async go(to) {
            const load = new Promise<void>((done) => { loaded = done; }), { errorText, loaderId } = await page.send("Page.navigate", { url: to });
            if (errorText) throw new Error(`${to}: ${errorText}`);
            if (loaderId) await inTime(`${to} to load`, load); // without one only the part after # is new, and nothing loads
            await settle();
          },
          async until(expression) {
            // While one page gives way to the next there is nothing to ask, and Chrome answers with an error.
            const look = async () => { for (;;) { if (await page.evaluate(`document.readyState === "complete" && (${expression})`).catch(() => false)) return; await sleep(20); } };
            await inTime(expression, look()); await settle();
          },
          send: (method, params) => send(method, params, sessionId),
          async evaluate(expression) {
            const { result, exceptionDetails } = await page.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
            if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
            return result.value;
          },
          async touch(...path) {
            const [first, last] = [path[0]!, path.at(-1)!];
            const finger = (type: string, at?: Point) => page.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [at] : [] });
            const mouse = (type: string, at: Point, buttons: number) => page.send("Input.dispatchMouseEvent", { type, ...at, button: "left", buttons, clickCount: 1 });
            await (phone ? finger("touchStart", first) : mouse("mousePressed", first, 1));
            for (const at of path.slice(1)) await (phone ? finger("touchMove", at) : mouse("mouseMoved", at, 1));
            await (phone ? finger("touchEnd") : mouse("mouseReleased", last, 0));
            await settle();
          },
          async middle(selector) {
            const spot = await page.evaluate(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.checkVisibility({ visibilityProperty: true }));
              if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
            if (spot === null) throw new Error(`${selector}: not to be seen`);
            if (spot.x < 0 || spot.x > width || spot.y < 0 || spot.y > height) throw new Error(`${selector}: outside the screen, at ${spot.x}, ${spot.y}`);
            return spot;
          },
          async press(key) {
            const code = KEYS[key];
            await page.send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: code, ...(key === "Enter" ? { text: "\r" } : {}) });
            await page.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: code });
            await settle();
          },
          async close() { listeners.delete(sessionId); await send("Target.disposeBrowserContext", { browserContextId }); },
        };
        // Two frames, so that what an action changed is drawn. With scripts off no frame is ever reported: there, a short wait.
        const settle = async () => { await (scripts ? page.evaluate("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))") : sleep(100)); };
        let loaded = () => {};
        listeners.set(sessionId, (method, params) => {
          if (method === "Page.loadEventFired") loaded();
          if (method === "Network.requestWillBeSent") page.requests.push(params.request.url);
          if (method === "Log.entryAdded") page.messages.push(`${params.entry.level}: ${params.entry.text}`);
          if (method === "Runtime.exceptionThrown") page.messages.push(`error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
          if (method === "Runtime.consoleAPICalled") page.messages.push(`${params.type}: ${params.args.map((arg: Params) => arg.value ?? arg.description).join(" ")}`);
        });
        for (const domain of ["Page", "Network", "Log", "Runtime"]) await page.send(`${domain}.enable`);
        await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
        await page.send("Emulation.setTouchEmulationEnabled", { enabled: phone });
        await page.send("Emulation.setScriptExecutionDisabled", { value: !scripts });
        if (calm) await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
        if (languages) await page.send("Emulation.setUserAgentOverride", { userAgent: await page.evaluate("navigator.userAgent"), acceptLanguage: languages });
        await page.go(url);
        return page;
      },
      close: cleanUp,
    };
  } catch (error) {
    await cleanUp();
    throw error;
  }
}

/** A wait that never ends would hang the whole test run. */
async function inTime<T>(what: string, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_done, fail) => { timer = setTimeout(() => fail(new Error(`waited ${PATIENCE_MS} ms for ${what}`)), PATIENCE_MS); });
  try { return await Promise.race([work, late]); } finally { clearTimeout(timer); }
}

/** An expression for `evaluate`: what sticks out of the screen. What a frame cuts off or scrolls inside itself is fine, but for words that are cut off. The width is the one we set: a phone's own `innerWidth` grows with the page. */
export const tooWide = (width: number): string => `[...document.querySelectorAll("body, body *")]
  .filter((e) => e.checkVisibility({ visibilityProperty: true }))
  .map((e) => [e, e.getBoundingClientRect()])
  .filter(([, box]) => box.width > 0 && (box.right > ${width} + 0.5 || box.left < -0.5))
  .filter(([e]) => { const says = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()), svg = e.ownerSVGElement;
    for (let f = svg ?? e.parentElement; f && f !== document.body; f = f.parentElement) { const over = getComputedStyle(f).overflowX, b = f.getBoundingClientRect(); if (over !== "visible" && b.left >= -0.5 && b.right <= ${width} + 0.5) return says && over !== "auto" && over !== "scroll"; } return true; })
  .map(([e, box]) => e.tagName + " " + Math.round(box.left) + " to " + Math.round(box.right) + ": " + e.textContent.slice(0, 40))
  .concat(document.documentElement.scrollWidth > ${width} ? ["the page is " + document.documentElement.scrollWidth + " wide"] : [])`;
