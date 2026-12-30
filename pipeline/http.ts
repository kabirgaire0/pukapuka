// The one place in the product that opens a connection.
// Whatever it refuses is an error, and an error ends the run: nothing is tried again or guessed.

/** Our name on the wire: what the program is, and nothing about who runs it. */
export const USER_AGENT = "official-price-pipeline/0.1";

/** The only hosts we ask. A redirect may not lead to any other. */
export const ALLOWED_HOSTS: readonly string[] = ["api.bls.gov", "www.e-stat.go.jp", "www.stat-search.boj.or.jp"];

/** The provider is away or will not serve us now: there is nothing to judge. An answer that arrives and is wrong is another error. */
export class NoAnswer extends Error {}

const REDIRECT_STATUSES = [301, 302, 303, 307, 308];
const MAX_REDIRECTS = 3;
const DEFAULT_TIMEOUT_MS = 30_000;

export interface FetchOptions {
  method?: "GET" | "POST";
  body?: string;
  contentType?: string;
  /** The most bytes we take, counted after any compression is undone. */
  maxBytes: number;
  /** For the whole answer, redirects and body included. */
  timeoutMs?: number;
}

/** The body of the answer. Only a whole answer is returned: status 200, with something in it. */
export async function fetchBytes(url: string, opts: FetchOptions, fetchImpl: typeof fetch = fetch): Promise<Uint8Array> {
  const { method = "GET", body, contentType, maxBytes, timeoutMs = DEFAULT_TIMEOUT_MS } = opts;
  const headers: Record<string, string> = { "user-agent": USER_AGENT };
  if (contentType !== undefined) headers["content-type"] = contentType;

  let address = allowed(url);
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(new NoAnswer(`no full answer from ${address.host} within ${timeoutMs} ms`)), timeoutMs);
  try {
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      // "manual", because fetch would otherwise follow a redirect to any host by itself.
      const response = await fetchImpl(address, { method, headers, body, redirect: "manual", signal: stop.signal });
      const location = response.headers.get("location");
      // Only a GET goes on to a new address. A POST that is sent elsewhere is an error like any other status.
      if (method === "GET" && REDIRECT_STATUSES.includes(response.status) && location !== null) {
        address = allowed(location, address);
        continue;
      }
      // Not 200 to 299: a 202 means "not ready yet", a 204 carries nothing and a 206 only a part.
      if (response.status !== 200) throw new NoAnswer(`HTTP ${response.status} from ${address.host}`);
      return await readAll(response, maxBytes, address.host);
    }
    throw new Error(`too many redirects from ${address.host}`);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    // fetch says only "fetch failed" or "terminated"; which host it was, and why, would be lost.
    const { code = "no code" } = (error.cause ?? {}) as { code?: string };
    throw new NoAnswer(`the connection to ${address.host} failed: ${error.message} (${code})`, { cause: error });
  } finally {
    clearTimeout(timer);
    stop.abort(); // lets go of a connection whose answer was not read to its end
  }
}

/** The address, if it is one we may ask. `host` holds the port too, unless it is the usual one. */
function allowed(address: string, base?: URL): URL {
  const url = new URL(address, base);
  if (url.protocol !== "https:") throw new Error(`only https is allowed, not ${url.protocol}`);
  if (!ALLOWED_HOSTS.includes(url.host)) throw new Error(`host not allowed: ${url.host}`);
  return url;
}

/** Counts the bytes as they arrive, so an answer past the limit is cut off and never held whole. */
async function readAll(response: Response, maxBytes: number, host: string): Promise<Uint8Array> {
  const pieces: Uint8Array[] = [];
  let size = 0;
  for await (const piece of response.body ?? []) {
    size += piece.byteLength;
    if (size > maxBytes) throw new Error(`the answer from ${host} is over ${maxBytes} bytes`);
    pieces.push(piece);
  }
  if (size === 0) throw new Error(`the answer from ${host} is empty`);
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const piece of pieces) {
    bytes.set(piece, at);
    at += piece.byteLength;
  }
  return bytes;
}

/**
 * A fetch that asks for each address once and hands the same bytes to later readers: several items stand in
 * one workbook. Only a whole answer with status 200 is kept. For GET requests made one after the other.
 */
export function rememberAnswers(fetchImpl: typeof fetch = fetch): typeof fetch {
  const kept = new Map<string, Uint8Array<ArrayBuffer>[]>();
  return async (input, init) => {
    const address = String(input);
    const known = kept.get(address);
    if (known !== undefined) return new Response(new Blob(known));
    const response = await fetchImpl(input, init);
    if (response.status !== 200 || response.body === null) return response;
    const pieces: Uint8Array<ArrayBuffer>[] = [];
    const copying = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(piece, out) { pieces.push(piece); out.enqueue(piece); },
      flush() { kept.set(address, pieces); },
    });
    return new Response(response.body.pipeThrough(copying));
  };
}
