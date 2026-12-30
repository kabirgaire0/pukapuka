// A visitor's entries stay on this device and in the address after the #, which no browser sends to a server. The address
// wins over what is kept; opening a page or somebody's link keeps nothing.
import { $, $$, store } from "../scripts/dom.ts";

export type Given = Record<string, unknown>;
const KEY = `tool.${$(".t-tool").dataset.tool}`;
const own = (): Given => { const had = store.get(KEY); return typeof had === "object" && had !== null ? (had as Given) : {}; };
const address = (): Given => Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
const write = (hash: string) => { try { history.replaceState(history.state, "", location.pathname + location.search + hash); } catch { /* too often: the next change writes it */ } };
let opening = false, writing = 0, pending: string | null = null;
const flush = () => { clearTimeout(writing); if (pending !== null) write(pending); pending = null; };
export function remember(entries: Record<string, string | number>): void {
  if (!opening) store.set(KEY, entries);
  clearTimeout(writing); writing = window.setTimeout(flush, 250);
  pending = `#${new URLSearchParams(Object.entries(entries).map(([key, value]) => [key, String(value)]))}`;
}
/** Opens the tool with the entries of the address, of this device or none, and again when the address changes. */
export function begin(known: string[], open: (given: Given) => void): void {
  // Before the link to the other language is followed, and before the page goes.
  addEventListener("click", flush, true); addEventListener("pagehide", flush);
  for (const link of $$<HTMLAnchorElement>("#lang a")) link.addEventListener("click", () => { link.hash = location.hash; });
  /** Shows entries that no visitor has just made: they are not kept. */
  const from = (given: Given) => { opening = true; try { open(given); } finally { opening = false; } };
  const read = () => { const given = address(); from(known.some((key) => key in given) ? given : own()); };
  $(".t-reset").onclick = () => { store.drop(KEY); from({}); };
  addEventListener("hashchange", read); read();
}
