// Sends the built site to Cloudflare, by the calls its own page describes and with nothing but Node, so that no
// package ever runs beside the key: https://developers.cloudflare.com/workers/static-assets/direct-upload/
//   1. the list of files, each with a sum and its size; the answer names those Cloudflare does not hold yet
//   2. these files   3. the version, which goes live at once   4. its workers.dev address, without preview addresses
// Until the third call has passed, visitors see the site as it was. Nothing is tried again: the next run sends it all anew.
// `node scripts/deploy.ts dist`, with DEPLOY_TO, CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { PROJECTS } from "./deploy-gate.ts";
import { isMap } from "./report.ts";

const API = "https://api.cloudflare.com/client/v4", TIMEOUT_MS = 60_000;
/** The kinds of file the site holds. Another kind stops the run until it is added: a visitor's browser goes by these names. */
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".json": "application/json", "": "text/plain; charset=utf-8", // the fonts' licences have no ending
};

interface Order { dir: string; to: string | undefined; account: string | undefined; token: string | undefined; api?: string }

/** How many files the site has. Any refusal is an error, and no error repeats the token or the account's number. */
export async function send({ dir, to = "", account = "", token = "", api = API }: Order): Promise<number> {
  const project = Object.hasOwn(PROJECTS, to) ? PROJECTS[to]! : null;
  if (project === null) throw new Error('DEPLOY_TO is neither "trial" nor "final"');
  if (token === "") throw new Error("CLOUDFLARE_API_TOKEN is not set");
  if (!/^[0-9a-f]{32}$/.test(account)) throw new Error("CLOUDFLARE_ACCOUNT_ID is not set, or is no account's number");

  const paths = (existsSync(dir) ? readdirSync(dir, { recursive: true, encoding: "utf8" }) : []).filter((path) => statSync(join(dir, path)).isFile()).sort();
  if (!paths.includes("_headers") || !paths.includes("index.html")) throw new Error("the folder holds no built site with its _headers");
  if (!paths.includes("404.html")) throw new Error("the folder holds no 404.html, the page for a wrong address");
  if (paths.some((path) => /(?:^|\/)\./.test(path))) throw new Error("the folder holds a file or folder whose name begins with a dot"); // such as .env
  const headers = readFileSync(join(dir, "_headers"), "utf8"), hides = /^\/\*\n(?: {2}.*\n)* {2}X-Robots-Tag: noindex/m.test(headers);
  if (hides !== (to === "trial")) throw new Error(hides ? "the final site was built without its address, so it asks search engines to stay away" : "the trial was built with an address, so search engines may list it");
  const files = paths.filter((path) => path !== "_headers").map((path) => {
    const bytes = readFileSync(join(dir, path)), kind = extname(path);
    if (!Object.hasOwn(TYPES, kind)) throw new Error(`${path}: a kind of file that TYPES in scripts/deploy.ts does not know`);
    return { path, bytes, type: TYPES[kind]!, hash: createHash("sha256").update(bytes).update(kind).digest("hex").slice(0, 32) };
  });

  const hidden = [token, account], hush = (text: string): string => hidden.reduce((left, key) => left.replaceAll(key, "***"), text);
  let after = "the site is as it was"; // what a failure means for visitors
  async function call(what: string, method: string, path: string, key: string, body: FormData | object): Promise<Record<string, unknown>> {
    let status = 0, answer: unknown = null;
    try {
      const isForm = body instanceof FormData;
      const response = await fetch(`${api}/accounts/${account}/workers${path}`, { method, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { authorization: `Bearer ${key}`, ...(isForm ? {} : { "content-type": "application/json" }) }, body: isForm ? body : JSON.stringify(body) });
      status = response.status;
      answer = await response.json().catch(() => null);
    } catch (error) {
      throw new Error(hush(`${what}: no answer: ${error instanceof Error ? error.message : "unknown"}; ${after}`)); // without the cause, which can hold the address
    }
    if (status >= 200 && status < 300 && isMap(answer) && answer.success === true) return isMap(answer.result) ? answer.result : {};
    const errors = isMap(answer) && Array.isArray(answer.errors) ? answer.errors.filter(isMap).map(({ code, message }) => `${code} ${message}`) : [];
    throw new Error(hush(`${what}: refused: ${[`HTTP ${status}`, ...errors, after].join("; ")}`));
  }

  const manifest = Object.fromEntries(files.map(({ path, hash, bytes }) => [`/${path}`, { hash, size: bytes.length }]));
  const session = await call("the list of files", "POST", `/scripts/${project}/assets-upload-session`, token, { manifest });
  if (typeof session.jwt !== "string" || !Array.isArray(session.buckets)) throw new Error("the list of files: an answer without its key or its list");
  if (session.jwt !== "") hidden.push(session.jwt);
  const wanted = session.buckets as unknown[];
  let done = wanted.length === 0 ? session.jwt : "";
  for (const bucket of wanted) {
    const form = new FormData();
    for (const hash of Array.isArray(bucket) ? bucket : [null]) {
      const file = files.find((one) => one.hash === hash);
      if (file === undefined) throw new Error("the files: asked for one that is not in the list");
      form.append(file.hash, new File([file.bytes.toString("base64")], file.hash, { type: file.type }));
    }
    const { jwt } = await call("the files", "POST", "/assets/upload?base64=true", session.jwt, form);
    if (typeof jwt === "string" && jwt !== "") hidden.push(done = jwt);
  }
  if (done === "") throw new Error("the files: Cloudflare did not say that it holds them all");

  const version = new FormData(), config = { html_handling: "auto-trailing-slash", not_found_handling: "404-page", _headers: headers };
  version.append("metadata", new Blob([JSON.stringify({ assets: { jwt: done, config } })], { type: "application/json" }));
  after = "the new version may be live all the same: look at the site";
  await call("the new version", "PUT", `/scripts/${project}`, token, version);
  await call("its address", "POST", `/scripts/${project}/subdomain`, token, { enabled: true, previews_enabled: false });
  return files.length;
}

if (import.meta.main) {
  const { DEPLOY_TO: to, CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = process.env;
  try {
    console.log(`deploy: ${await send({ dir: process.argv[2] ?? "dist", to, account, token })} files are the new version (${to})`);
  } catch (error) {
    console.error(`deploy: ${error instanceof Error ? error.message : "failed"}`);
    process.exitCode = 1;
  }
}
