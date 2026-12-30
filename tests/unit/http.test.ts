// Task T2 of coordination/plans/2026-12-30-spikes-and-first-slice.md: the one function that opens a connection.
// No test here opens one: every answer comes from a stand-in for fetch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALLOWED_HOSTS, fetchBytes, rememberAnswers } from "../../pipeline/http.ts";

// Part 1: the plan's five tests, unchanged but for the type of `bytes`, which the compiler wants exact.

const fake = (status: number, bytes: Uint8Array<ArrayBuffer>, seen?: Headers): typeof fetch =>
  (async (_url, init) => { seen && new Headers(init?.headers).forEach((v, k) => seen.set(k, v)); return new Response(bytes, { status }); }) as typeof fetch;

test("stops past the size limit", () => assert.rejects(fetchBytes("https://api.bls.gov/x", { maxBytes: 10 }, fake(200, new Uint8Array(11))), /over 10 bytes/));
test("refuses a host that is not on the list", () => assert.rejects(fetchBytes("https://example.com/x", { maxBytes: 10 }, fake(200, new Uint8Array(1))), /host not allowed: example\.com/));
test("refuses http", () => assert.rejects(fetchBytes("http://api.bls.gov/x", { maxBytes: 10 }, fake(200, new Uint8Array(1))), /https/));
test("a 503 is an error", () => assert.rejects(fetchBytes("https://api.bls.gov/x", { maxBytes: 10 }, fake(503, new Uint8Array(1))), /HTTP 503 from api\.bls\.gov/));
test("gives the pipeline's name", async () => { const seen = new Headers(); await fetchBytes("https://api.bls.gov/x", { maxBytes: 10 }, fake(200, new Uint8Array(1), seen)); assert.equal(seen.get("user-agent"), "official-price-pipeline/0.1"); });

// Part 2: what the plan's list leaves open.

// Which hosts are asked at all.

test("both official hosts are allowed", async () => {
  for (const host of ["api.bls.gov", "www.e-stat.go.jp"]) {
    assert.deepEqual(await fetchBytes(`https://${host}/x`, { maxBytes: 10 }, fake(200, new Uint8Array([7]))), new Uint8Array([7]));
  }
});

test("a look-alike of an allowed host is never asked", async () => {
  const lookAlikes = ["https://api.bls.gov.example.com/x", "https://example.com/api.bls.gov", "https://notapi.bls.gov/x", "https://api.bls.gov:8443/x"];
  for (const address of lookAlikes) {
    let asked = 0;
    await assert.rejects(fetchBytes(address, { maxBytes: 10 }, async () => { asked++; return new Response("x"); }), /host not allowed/, address);
    assert.equal(asked, 0, address);
  }
});

// Redirects.

/**
 * A stand-in for a site with redirects. It treats them as Node's own fetch does: unless it is told
 * not to, it follows them by itself, to any host, and the caller sees only the last answer.
 */
function site(pages: Record<string, string | { status: number; to: string }>, asked: string[]): typeof fetch {
  return (async (input, init) => {
    let address = String(input);
    for (let hop = 0; hop < 20; hop++) {
      asked.push(address);
      const page = pages[address];
      if (typeof page === "string") return new Response(page);
      if (init?.redirect === "error") break;
      if (init?.redirect === "manual") return new Response(null, { status: page.status, headers: { location: page.to } });
      address = new URL(page.to, address).href;
    }
    throw new TypeError("fetch failed");
  }) as typeof fetch;
}

const A = "https://www.e-stat.go.jp/a";

test("a redirect to another host is refused, and that host is never asked", async () => {
  const asked: string[] = [];
  const pages = { [A]: { status: 302, to: "https://example.com/a" }, "https://example.com/a": "not ours" };
  await assert.rejects(fetchBytes(A, { maxBytes: 10 }, site(pages, asked)), /host not allowed: example\.com/);
  assert.deepEqual(asked, [A]);
});

test("a redirect to http is refused, even on the same host", async () => {
  const asked: string[] = [];
  const pages = { [A]: { status: 301, to: "http://www.e-stat.go.jp/a" }, "http://www.e-stat.go.jp/a": "open" };
  await assert.rejects(fetchBytes(A, { maxBytes: 10 }, site(pages, asked)), /https/);
  assert.deepEqual(asked, [A]);
});

test("a redirect on an allowed host is followed", async () => {
  const asked: string[] = [];
  const pages = { [A]: { status: 302, to: "/b?x=1" }, "https://www.e-stat.go.jp/b?x=1": "here" };
  assert.equal(new TextDecoder().decode(await fetchBytes(A, { maxBytes: 10 }, site(pages, asked))), "here");
  assert.deepEqual(asked, [A, "https://www.e-stat.go.jp/b?x=1"]);
});

test("redirects that lead in a circle are an error", async () => {
  const asked: string[] = [];
  await assert.rejects(fetchBytes(A, { maxBytes: 10 }, site({ [A]: { status: 302, to: A } }, asked)), /too many redirects from www\.e-stat\.go\.jp/);
  assert.ok(asked.length <= 5, `asked ${asked.length} times`);
});

test("a redirect that names no address is an error", () =>
  assert.rejects(fetchBytes(A, { maxBytes: 10 }, fake(302, new Uint8Array(1))), /HTTP 302 from www\.e-stat\.go\.jp/));

test("a POST is not passed on to another address", async () => {
  const asked: string[] = [];
  const pages = { "https://api.bls.gov/x": { status: 307, to: "/y" }, "https://api.bls.gov/y": "moved" };
  await assert.rejects(fetchBytes("https://api.bls.gov/x", { method: "POST", body: "{}", maxBytes: 10 }, site(pages, asked)), /HTTP 307 from api\.bls\.gov/);
  assert.deepEqual(asked, ["https://api.bls.gov/x"]);
});

// Answers that are not whole. A program that asks once has to refuse them: nobody comes back for the rest.

test("a 202, which asks us to come back later, is an error", () =>
  assert.rejects(fetchBytes(A, { maxBytes: 10 }, fake(202, new Uint8Array(1))), /HTTP 202 from www\.e-stat\.go\.jp/));

test("a 206, which carries a part of the bytes, is an error", () =>
  assert.rejects(fetchBytes(A, { maxBytes: 10 }, fake(206, new Uint8Array(1))), /HTTP 206 from www\.e-stat\.go\.jp/));

test("a 204, which carries nothing, is an error", () =>
  assert.rejects(fetchBytes(A, { maxBytes: 10 }, async () => new Response(null, { status: 204 })), /HTTP 204 from www\.e-stat\.go\.jp/));

test("a 200 with nothing in it is an error", async () => {
  await assert.rejects(fetchBytes(A, { maxBytes: 10 }, fake(200, new Uint8Array(0))), /www\.e-stat\.go\.jp.*empty/);
  await assert.rejects(fetchBytes(A, { maxBytes: 10 }, async () => new Response(null)), /www\.e-stat\.go\.jp.*empty/);
});

// The size of an answer.

test("an answer in pieces, exactly at the limit, comes back whole", async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of [[0, 1, 2], [253], [254, 255]]) controller.enqueue(new Uint8Array(piece));
      controller.close();
    },
  });
  assert.deepEqual(await fetchBytes("https://api.bls.gov/x", { maxBytes: 6 }, async () => new Response(body)), new Uint8Array([0, 1, 2, 253, 254, 255]));
});

test("an answer that goes on and on is cut off at the limit", async () => {
  let pieces = 0;
  let letGo = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(new Uint8Array(4));
      if (++pieces === 1000) controller.close(); // so that a version that reads it all fails instead of hanging
    },
    cancel() { letGo = true; },
  });
  await assert.rejects(fetchBytes("https://api.bls.gov/x", { maxBytes: 10 }, async () => new Response(body)), /over 10 bytes/);
  assert.ok(pieces < 10, `${pieces} pieces of 4 bytes were read`);
  assert.ok(letGo, "the rest of the answer was not let go");
});

// Time.

test("an answer that does not start in time is an error", () => {
  const silent = ((_url, init) =>
    new Promise((_resolve, reject) => { init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason)); })) as typeof fetch;
  return assert.rejects(fetchBytes("https://api.bls.gov/x", { maxBytes: 10, timeoutMs: 20 }, silent), /api\.bls\.gov.*20 ms/);
});

test("an answer that stalls half way is an error", { timeout: 5_000 }, () => {
  const stalling = (async (_url, init) => new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(1));
      init!.signal!.addEventListener("abort", () => controller.error(init!.signal!.reason));
    },
  }))) as typeof fetch;
  return assert.rejects(fetchBytes("https://api.bls.gov/x", { maxBytes: 10, timeoutMs: 20 }, stalling), /api\.bls\.gov.*20 ms/);
});

test("without a limit of its own, an answer has 30 seconds", { timeout: 5_000 }, async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const silent = ((_url, init) =>
    new Promise((_resolve, reject) => { init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason)); })) as typeof fetch;
  const answer = assert.rejects(fetchBytes("https://api.bls.gov/x", { maxBytes: 10 }, silent), /30000 ms/);
  t.mock.timers.tick(30_000);
  await answer;
});

// Connections that break. Node's fetch says only "fetch failed" or "terminated" and keeps the reason in `cause`.

const broken = (message: string, code: string) => new TypeError(message, { cause: Object.assign(new Error("x"), { code }) });

test("a connection that fails names the host and the reason", () => {
  const failing = (async () => { throw broken("fetch failed", "ENOTFOUND"); }) as typeof fetch;
  return assert.rejects(fetchBytes("https://api.bls.gov/x", { maxBytes: 10 }, failing), /api\.bls\.gov.*fetch failed.*ENOTFOUND/);
});

test("an answer that breaks off half way is an error, not a short answer", () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(1)); },
    pull(controller) { controller.error(broken("terminated", "UND_ERR_SOCKET")); },
  });
  return assert.rejects(fetchBytes(A, { maxBytes: 10 }, async () => new Response(body)), /www\.e-stat\.go\.jp.*terminated.*UND_ERR_SOCKET/);
});

test("the connection of a refused answer is let go", async () => {
  let signal: AbortSignal | undefined;
  const busy = (async (_url, init) => { signal = init!.signal!; return new Response("busy", { status: 503 }); }) as typeof fetch;
  await assert.rejects(fetchBytes("https://api.bls.gov/x", { maxBytes: 10 }, busy), /HTTP 503/);
  assert.equal(signal?.aborted, true);
});

// The request.

test("a POST carries its body and content type", async () => {
  let sent: RequestInit | undefined;
  const spy = (async (_url, init) => { sent = init; return new Response("ok"); }) as typeof fetch;
  await fetchBytes("https://api.bls.gov/x", { method: "POST", body: "{}", contentType: "application/json", maxBytes: 10 }, spy);
  assert.equal(sent?.method, "POST");
  assert.equal(sent?.body, "{}");
  assert.equal(new Headers(sent?.headers).get("content-type"), "application/json");
});

test("the hosts we ask, and no other", () => assert.deepEqual(ALLOWED_HOSTS, ["api.bls.gov", "www.e-stat.go.jp", "www.stat-search.boj.or.jp"]));

// An answer that several items read is asked for once.

test("the same address is asked for once, and every reader gets the whole answer", async () => {
  const asked: string[] = [];
  const once = rememberAnswers(async (url) => { asked.push(String(url)); return new Response(`answer to ${url}`); });
  const read = async (path: string) => new TextDecoder().decode(await fetchBytes(`https://www.e-stat.go.jp/${path}`, { maxBytes: 100 }, once));
  assert.deepEqual([await read("a"), await read("a"), await read("b"), await read("a")], ["a", "a", "b", "a"].map((p) => `answer to https://www.e-stat.go.jp/${p}`));
  assert.deepEqual(asked, ["https://www.e-stat.go.jp/a", "https://www.e-stat.go.jp/b"]);
});
test("a refusal, a redirect and an answer that is too long are not kept", async () => {
  const kinds = [() => new Response("no", { status: 503 }), () => new Response(null, { status: 302, headers: { location: "/c" } }), () => new Response("x".repeat(101))];
  for (const kind of kinds) {
    let first = true;
    const once = rememberAnswers(async () => { if (!first) return new Response("fine"); first = false; return kind(); });
    const read = () => fetchBytes("https://www.e-stat.go.jp/a", { maxBytes: 100 }, once);
    const text = await read().then((bytes) => new TextDecoder().decode(bytes), () => "error");
    assert.equal(text, kind().status === 302 ? "fine" : "error");
    assert.equal(new TextDecoder().decode(await read()), "fine");
  }
});
