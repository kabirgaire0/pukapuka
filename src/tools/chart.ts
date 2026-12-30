// The chart of the tools: lines and areas over years, with a line to drag. The build and the browser draw it with the same code.
import { h, type El } from "../lib/nodes.ts";

export interface Series {
  /** "band" fills down to the series `to`; "none" is that lower edge, seen only as a name and a dot. */
  kind: "line" | "area" | "band" | "none";
  colour: string;
  v: number[];
  name: string;
  /** The name where there is little room. */
  brief?: string;
  opacity?: number;
  edge?: string;
  dash?: boolean;
  to?: number;
}
export interface Chart {
  series: Series[];
  hi: number;
  lo?: number;
  /** Points in a year: 12 for months. */
  unit?: number;
  /** The colour behind the chart. */
  back?: string;
  /** Dark words, for a chart whose yellow lies under the scale. */
  inkTicks?: boolean;
  /** A dotted line at this point. */
  mark?: number;
  /** Width kept free at the right for the names. */
  room?: number;
  /** The year written under a point, or null. */
  year(i: number): number | null;
  flag(i: number): string;
  tick(v: number): string;
  value(v: number, slim?: boolean): string;
}

const DOTS = 90;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lengthOf = ({ series }: Chart) => series[0]!.v.length;
const spread = (v: number[]) => Array.from({ length: DOTS + 1 }, (_, k) => { const at = (k / DOTS) * (v.length - 1), i = Math.min(v.length - 2, Math.floor(at)); return v[i]! + (v[i + 1]! - v[i]!) * (at - i); });
/** Everything that moves when the numbers do, in one row: the two ends of the scale, then each series in 91 steps. */
export const flatten = (chart: Chart): number[] => [chart.lo ?? 0, chart.hi, ...chart.series.flatMap(({ v }) => spread(v))];
export const cursorOf = (chart: Chart, cursor: number | null) => (cursor === null ? lengthOf(chart) - 1 : clamp(cursor, 0, lengthOf(chart) - 1));
/** Where the years begin and end, from the left. A narrow chart on a wide screen has the large type and needs more room for it than a phone. */
export const sides = (chart: Chart, W: number) => { const slim = W < 560, small = W < 430; return { slim, small, L: slim ? 12 : 26, R: W - (small ? 130 : slim ? 154 : chart.room ?? 202) }; };
export const cursorAt = (chart: Chart, W: number, x: number) => { const { L, R } = sides(chart, W), last = lengthOf(chart) - 1; return clamp(Math.round(((x - L) / (R - L)) * last), 0, last); };

/** What stands inside the <svg> of W by H, and what a screen reader is told. */
export function paint(chart: Chart, flat: number[], W: number, H: number, cursor: number | null): { parts: El[]; told: string; at: number; last: number } {
  const n = lengthOf(chart), last = n - 1, { slim, small, L, R } = sides(chart, W), T = 52, B = H - 34, [lo, hi] = [flat[0]!, flat[1]!], out: El[] = [];
  const x = (k: number) => L + (k / DOTS) * (R - L), y = (v: number) => B - ((v - lo) / (hi - lo)) * (B - T), row = (s: number) => flat.slice(2 + s * (DOTS + 1), 2 + (s + 1) * (DOTS + 1));
  const draw = (tag: string, attrs: Record<string, string | number>, text?: string | number) => { out.push(h(tag, attrs, text)); };
  const f = (v: number) => v.toFixed(1), path = (v: number[]) => v.map((value, k) => `${k ? "L" : "M"}${f(x(k))} ${f(y(value))}`).join("");
  const raw = (hi - lo) / 4, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw)!;
  chart.series.forEach((s, k) => {
    const v = row(k), floor = f(y(Math.max(lo, 0)));
    if (s.kind === "area") draw("path", { d: `${path(v)}L${f(R)} ${floor}L${f(L)} ${floor}z`, fill: s.colour, opacity: s.opacity ?? 1 });
    if (s.kind === "band") { const low = row(s.to!); draw("path", { d: `${path(v)}${low.map((_, i) => `L${f(x(DOTS - i))} ${f(y(low[DOTS - i]!))}`).join("")}z`, fill: s.colour, opacity: s.opacity ?? 0.4 }); }
  });
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) {
    draw("line", { x1: L, x2: R, y1: f(y(t)), y2: f(y(t)), class: "grid" });
    draw("text", { x: L + (chart.inkTicks ? 8 : 0), y: f(y(t) - 6), opacity: 0.85, ...(chart.inkTicks ? { class: "ink" } : {}) }, chart.tick(t));
  }
  chart.series.forEach((s, k) => { if (s.kind === "line" || s.edge) draw("path", { d: path(row(k)), class: "line", stroke: s.edge ?? s.colour, ...(s.dash ? { "stroke-dasharray": "3 13" } : {}) }); });
  const xOf = (i: number) => f(L + (i / last) * (R - L));
  if (chart.mark !== undefined) draw("line", { x1: xOf(chart.mark), x2: xOf(chart.mark), y1: T, y2: B, stroke: "currentColor", "stroke-width": 2, "stroke-dasharray": "3 8" });
  const every = [1, 2, 5, 10, 20].find((k) => (last / (chart.unit ?? 1) / k) * (slim ? 60 : 74) <= R - L) ?? 20;
  for (let i = 0; i < n; i++) { const year = chart.year(i); if (year !== null && year % every === 0) draw("text", { x: xOf(i), y: H - 10, "text-anchor": "middle" }, year); }
  const c = cursorOf(chart, cursor), cx = L + (c / last) * (R - L), near = Math.round((c / last) * DOTS), flag = chart.flag(c);
  draw("line", { x1: f(cx), x2: f(cx), y1: 40, y2: B, class: "cur" });
  const wide = [...flag].reduce((w, ch) => w + (ch > "⿿" ? 22 : 10.5), 26), left = clamp(cx - wide / 2, 4, W - wide - 4);
  draw("rect", { x: f(left), y: 8, width: wide, height: 34, rx: 17, class: "flag" });
  draw("text", { x: f(left + wide / 2), y: 33, "text-anchor": "middle", class: "when" }, flag);
  const tags = chart.series.map((s, k) => ({ s, y: y(row(k)[near]!), end: y(row(k)[DOTS]!), at: 0 })).filter(({ s }) => s.name);
  for (const { s, y: cy } of tags) draw("circle", { cx: f(cx), cy: f(cy), r: 9, fill: s.edge ?? s.colour, stroke: chart.back ?? "#17104A", "stroke-width": 4 });
  tags.sort((a, b) => a.end - b.end);
  const gap = small ? 45 : 58;
  tags.forEach((t, k) => { t.at = Math.max(t.end, k ? tags[k - 1]!.at + gap : T + 16); }); // clear of the flag
  for (let k = tags.length - 1, floor = B - 14; k >= 0; k--, floor -= gap) tags[k]!.at = Math.min(tags[k]!.at, floor);
  for (const { s, at } of tags) {
    draw("rect", { x: R + 12, y: f(at - 20), width: 7, height: small ? 38 : 46, fill: s.edge ?? s.colour });
    draw("text", { x: R + 26, y: f(at - 5), class: "name" }, slim ? s.brief ?? s.name : s.name);
    draw("text", { x: R + 26, y: f(at + (small ? 17 : 24)), class: "val" }, chart.value(s.v[c]!, slim));
  }
  return { parts: out, told: `${flag}: ${tags.map(({ s }) => `${s.name} ${chart.value(s.v[c]!)}`).join(", ")}`, at: c, last };
}
