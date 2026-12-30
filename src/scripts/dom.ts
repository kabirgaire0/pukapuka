// The browser's half of lib/nodes.ts, and what stays on the visitor's own device. Nothing is sent anywhere.
import { flat, type Child } from "../lib/nodes.ts";
import type { Lang } from "../lib/words.ts";

export const lang = document.documentElement.lang as Lang;
export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const $ = <E extends Element = HTMLElement>(selector: string, from: ParentNode = document): E => { const found = from.querySelector<E>(selector); if (!found) throw new Error(`the page has no ${selector}`); return found; };
export const $$ = <E extends Element = HTMLElement>(selector: string, from: ParentNode = document): E[] => [...from.querySelectorAll<E>(selector)];

const SVG = "http://www.w3.org/2000/svg";
export const make = (child: Child, drawing = false): Node[] => flat(child).map((part) => {
  if (typeof part === "string") return document.createTextNode(part);
  const svg = drawing || part.tag === "svg", el = svg ? document.createElementNS(SVG, part.tag) : document.createElement(part.tag);
  for (const [name, value] of Object.entries(part.attrs)) if (value !== undefined) el.setAttribute(name, String(value));
  el.append(...make(part.kids, svg));
  return el;
});
/** Puts new content in the place of the old. */
export const put = (el: Element, child: Child): void => el.replaceChildren(...make(child, el instanceof SVGElement));

const shelf = (area: () => Storage) => ({
  get(key: string): unknown { try { return JSON.parse(area().getItem(`money.${key}`) ?? "null"); } catch { return null; } },
  set(key: string, value: unknown): void { try { area().setItem(`money.${key}`, JSON.stringify(value)); } catch { /* storage is off: the page works without */ } },
  drop(key: string): void { try { area().removeItem(`money.${key}`); } catch { /* as above */ } },
});
/** Stays on the device. */
export const store = shelf(() => localStorage);
/** Lasts as long as the tab. */
export const visit = shelf(() => sessionStorage);

/** The choices of a page in its address, so that a link holds them. */
export const readQuery = (): Record<string, string> => Object.fromEntries(new URLSearchParams(location.search));
export const setQuery = (query: Record<string, string | number>): void => { const s = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString(); history.replaceState(history.state, "", `${location.pathname}${s ? `?${s}` : ""}`); };

/** What a page wants to find again after the language toggle, beside its address: a small object of plain values. */
type Kept = Record<string, unknown>;
const pageOf = (path: string): string => path.replace(/^\/(ja|en)\//, "");
const came = visit.get("keep") as { page: string; scroll: number; kept: Kept } | null;
visit.drop("keep");
export const back: { scroll: number; kept: Kept } | null = came && came.page === pageOf(location.pathname) ? came : null;
/** The object the same page gave to `keepOnSwitch` in the other language, or an empty one. */
export const kept: Kept = back?.kept ?? {};
let giving: () => Kept = () => ({});
export const keepOnSwitch = (give: () => Kept): void => { giving = give; };
export const leave = (): void => visit.set("keep", { page: pageOf(location.pathname), scroll: scrollY, kept: giving() });

/** Numbers that count up to their new value. */
const running = new WeakMap<Element, { at: number; frame: number }>();
export function countTo(el: Element, to: number, format: (n: number) => string): void {
  const { at: from = 0, frame = 0 } = running.get(el) ?? {}; cancelAnimationFrame(frame);
  const run = { at: to, frame: 0 }; running.set(el, run);
  if (calm || document.hidden) { el.textContent = format(to); return; }
  const start = performance.now(), step = (now: number): void => { const p = Math.max(0, Math.min(1, (now - start) / 550)); el.textContent = format(from + (to - from) * (1 - (1 - p) ** 3)); if (p < 1) run.frame = requestAnimationFrame(step); };
  step(start);
}
export const openInfo = (notes?: Child): void => { const box = $<HTMLDialogElement>("#info"); if (notes !== undefined) put($("div", box), notes); box.showModal(); };
