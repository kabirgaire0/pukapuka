// Prices: the chosen things as lines, with their figures for one month beside them.
import { INK, pic, trolley } from "../lib/art.ts";
import { BILLS, type Back, type Book } from "../lib/book.ts";
import { h, type Child, type El } from "../lib/nodes.ts";
import { clamp, pct } from "../lib/words.ts";

export const HUES = ["#E0214F", "#2349E8", "#08805E", "#C77700"];
export const YEARS = [2019, 2025] as const;
export interface View { on: string[]; measure: "chg" | "yen"; us: boolean; since: number; sum: boolean; at: number; table: boolean; hues: Record<string, number> }
export interface Line { key: string; ids: string[]; hue: number; /** Left out of a sum: the survey changed them. */ left: string[]; breaks: number[]; JP: (number | null)[]; US: (number | null)[] | null }

const drawn = (id: string): string => (id === "yen" ? "dollar" : id);
export const known = (b: Book): string[] => [...b.ids, "yen"];
/** The choices in an address; whatever does not fit falls back. */
export function readView(b: Book, query: Record<string, string>): View {
  const asked = (query.i ?? "").split(",").filter((id) => known(b).includes(id));
  return { on: asked.length ? [...new Set(asked)] : ["rice", "eggs", "butter"], measure: query.m === "yen" ? "yen" : "chg", us: query.us === "1", since: clamp(Math.trunc(Number(query.y)) || YEARS[0], ...YEARS), sum: query.sum === "1", at: b.last, table: false, hues: {} };
}
export const queryOf = (v: View): Record<string, string | number> => ({ i: v.on.join(","), m: v.measure, y: v.since, ...(v.us && { us: 1 }), ...(v.sum && { sum: 1 }) });
export const together = (v: View): boolean => v.sum || v.on.length > 4;

/** A line keeps its colour while it is on. */
function colour(v: View): void {
  for (const id of Object.keys(v.hues)) if (!v.on.includes(id)) delete v.hues[id];
  for (const id of v.on) v.hues[id] ??= Math.max(0, HUES.findIndex((_, i) => !Object.values(v.hues).includes(i)));
}
export function linesOf(b: Book, v: View): { from: number; lines: Line[] } {
  colour(v);
  const { months, rate, last } = b, from = months.indexOf(`${v.since}-01`), one = together(v), ids = v.on.filter((id) => !(one && id === "yen"));
  const raw = (id: string, c: "JP" | "US", i: number): number | null => { if (c === "JP") return b.price(id, i); const p = id === "yen" ? null : b.thing(id).US[i]; return p == null ? null : (v.measure === "yen" ? p * rate[i]! : p) * b.thing(id).share[b.lang]; };
  const make = (list: string[], c: "JP" | "US"): (number | null)[] => {
    const sums = months.map((_, i) => list.reduce<number | null>((s, id) => { const p = raw(id, c, i); return s === null || p === null ? null : s + p; }, 0));
    if (v.measure === "yen") return sums.map((x, i) => (i < from ? null : x));
    const year = sums.filter((x, i): x is number => x !== null && months[i]!.startsWith(String(v.since))), mean = year.reduce((p, q) => p + q, 0) / year.length;
    return sums.map((x, i) => (x === null || i < from || !year.length ? null : (x / mean - 1) * 100));
  };
  const cuts = (id: string): number[] => (id === "yen" ? [] : b.thing(id).changes.map((c) => months.indexOf(c)).filter((i) => i > from && i <= last));
  const groups = one ? [{ key: "all", ids, hue: 0 }] : v.on.map((id) => ({ key: id, ids: [id], hue: v.hues[id]! }));
  return { from, lines: groups.map((q) => {
    // A sum of changes leaves out what the survey changed, unless nothing else is there.
    const steady = q.key === "all" && v.measure === "chg" ? q.ids.filter((id) => !cuts(id).length) : [], held = steady.length ? steady : q.ids;
    return { ...q, ids: held, left: q.ids.filter((id) => !held.includes(id)), breaks: [...new Set(held.flatMap(cuts))].sort((x, y) => x - y), JP: make(held, "JP"), US: v.us && q.key !== "yen" ? make(held, "US") : null };
  }) };
}
const broke = (q: Line, i: number): number | undefined => q.breaks.findLast((x) => x <= i);
/** The figure for a month never compares two products: after a change of the survey's item it counts from that change. */
export function figure(b: Book, v: View, q: Line, i: number): number | null {
  const start = broke(q, i); if (v.measure === "yen" || start === undefined) return q.JP[i] ?? null;
  const sum = (m: number): number | null => q.ids.reduce<number | null>((s, id) => { const p = b.price(id, m); return s === null || p === null ? null : s + p; }, 0), now = sum(i), was = sum(start);
  return now === null || was === null ? null : (now / was - 1) * 100;
}
const say = (b: Book, v: View, n: number | null | undefined): string => (n == null ? "–" : v.measure === "chg" ? pct(n) : b.yen(n));
const unlike = (b: Book, q: Line): boolean => q.ids.some((id) => id !== "yen" && b.thing(id).unlike);
const nameOf = (b: Book, q: Line): string => (q.key !== "all" ? b.name(q.key) : q.ids.length === 1 ? b.t(`${b.name(q.ids[0]!)} alone`, `${b.name(q.ids[0]!)}のみ`) : b.t(`${q.ids.length} things together`, `${q.ids.length}品の合計`));

/** The figures of one month. */
export function read(b: Book, v: View, lines: Line[]): Child {
  const { t, when } = b, m = v.at, chg = v.measure === "chg";
  return [h("p", {}, when(m)), lines.map((q) => {
    const start = broke(q, m), all = q.key === "all", turn = BILLS.includes(q.key) ? (b.supported(m, q.key) ? t("with a government discount", "政府の値引きあり") : b.supportTurn(m, q.key) === "ended" ? t("a government discount had ended", "政府の値引きは終了") : "") : "";
    const price = q.ids.some((id) => b.price(id, m) === null) ? "–" : b.yen(b.total(q.ids, m));
    const us = q.US && !(chg && start !== undefined) ? (q.US[m] == null ? t("no US price", "アメリカは値段なし") : `${t("US ", "アメリカ ")}${say(b, v, q.US[m])}${unlike(b, q) ? t(", not the same kind", "（種類は別）") : ""}`) : "";
    const notes = [chg ? `${m === b.last ? t("now ", "いま") : t("then ", "当時")}${price}` : all ? "" : b.amount(q.key), us,
      start === undefined ? "" : chg ? t(`since ${when(start)}, when the survey changed ${all ? "an item" : "the item"}`, `調査品目が変わった${when(start)}から`) : t(`item changed in ${when(start)}`, `${when(start)}に品目変更`), turn,
      q.left.length ? t(`${q.left.length === 1 ? b.name(q.left[0]!).toLowerCase() : `${q.left.length} changed items`} left out`, `品目変更の${q.left.length === 1 ? b.name(q.left[0]!) : `${q.left.length}品`}を除く`) : ""];
    return h("div", { class: `hue${q.hue}` }, h("span", {}, nameOf(b, q)), h("b", {}, say(b, v, figure(b, v, q, m))), h("small", {}, notes.filter(Boolean).join(t(", ", "、"))));
  })];
}

export interface Chart { drawing: El; x(i: number): number; y(v: number): number; left: number; right: number }
export function chart(b: Book, v: View, from: number, lines: Line[], w: number, high: number): Chart {
  const { months, last, t } = b, all = lines.flatMap((q) => [...q.JP, ...(q.US ?? [])]).filter((n): n is number => n !== null);
  const left = 24, right = w - (w < 600 ? 84 : 128), top = 36, bottom = high - 44, hi = Math.max(...all, 1) * 1.08, lo = Math.min(0, Math.min(...all) * 1.15), x = (i: number) => left + ((i - from) / (last - from)) * (right - left), y = (n: number) => bottom - ((n - lo) / (hi - lo)) * (bottom - top);
  const unit = (hi - lo) / 5, ten = 10 ** Math.floor(Math.log10(unit)), step = [1, 2, 5, 10].map((k) => k * ten).find((k) => k >= unit)!, ticks: number[] = []; for (let n = Math.ceil(lo / step) * step; n <= hi; n += step) ticks.push(Math.abs(n) < 1e-9 ? 0 : n);
  const path = (list: (number | null)[]): string => { let pen = false; return list.map((n, i) => { if (n === null) { pen = false; return ""; } const s = `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(n).toFixed(1)}`; pen = true; return s; }).join(""); };
  const years = months.flatMap((m, i) => (i >= from && m.endsWith("-01") ? [i] : [])).filter((_, k, a) => w > 600 || a.length < 5 || k % 2 === 0);
  // Pictures at the ends name the lines; they are pushed apart when they would touch.
  const tips = lines.map((q) => ({ q, y: y(q.JP.findLast((n) => n !== null) ?? 0) })).sort((p, q) => p.y - q.y);
  tips.forEach((tip, i) => { if (i) tip.y = Math.max(tip.y, tips[i - 1]!.y + 42); });
  for (let i = tips.length - 1, max = bottom - 10; i >= 0; i--, max -= 42) tips[i]!.y = Math.min(tips[i]!.y, max);
  const n1 = (n: number) => Number(n.toFixed(1));
  const drawing = h("svg", { role: "img", viewBox: `0 0 ${w} ${high}`, "aria-label": `${v.measure === "chg" ? t(`Change since ${v.since}`, `${v.since}年からの変化率`) : t("Prices in yen", "値段（円）")}: ${lines.map((q) => (q.key === "all" ? t("all chosen things together", "選んだものの合計") : b.name(q.key))).join(", ")}` },
    ticks.map((n) => [h("path", { d: `M${left} ${n1(y(n))}H${right}`, stroke: INK, "stroke-opacity": n === 0 ? 0.7 : 0.13 }), h("text", { x: left, y: n1(y(n) - 6) }, say(b, v, n))]),
    years.map((i) => h("text", { x: n1(x(i)), y: high - 14, "text-anchor": i === from ? "start" : "middle" }, months[i]!.slice(0, 4))),
    h("defs", {}, h("clipPath", { id: "cut" }, h("rect", { width: 9999, height: high }))),
    h("g", { "clip-path": "url(#cut)", fill: "none", "stroke-linejoin": "round", "stroke-linecap": "round" },
      lines.map((q) => [q.US && h("path", { d: path(q.US), stroke: HUES[q.hue], "stroke-width": 3, "stroke-dasharray": "2 8" }),
        [from, ...q.breaks].map((start, n, starts) => h("path", { d: path(q.JP.map((p, i) => (i >= start && i < (starts[n + 1] ?? Infinity) ? p : null))), stroke: HUES[q.hue], "stroke-width": 5, "stroke-opacity": n ? 0.5 : 1 }))]),
      lines.flatMap((q) => q.breaks.map((i, n) => { const p = q.JP[i]; if (p == null) return null; const end = x(i) > right - 120;
        return [h("circle", { cx: n1(x(i)), cy: n1(y(p)), r: 7, fill: "#fff", stroke: HUES[q.hue], "stroke-width": 4 }),
          n || lines.length > 4 ? null : h("text", { x: n1(x(i) + (end ? -12 : 0)), y: n1(y(p) - 16), "text-anchor": end ? "end" : "middle", stroke: "#fff", "stroke-width": 5, "paint-order": "stroke" }, t("item changed", "品目変更"))]; }))),
    h("path", { class: "cross", d: `M${n1(x(v.at))} 14V${high - 44}`, stroke: INK, "stroke-width": 2 }),
    lines.map((q, k) => h("circle", { class: `d${k}`, cx: n1(x(v.at)), cy: n1(y(q.JP[v.at] ?? 0)), r: 9, fill: HUES[q.hue], stroke: "#fff", "stroke-width": 3 })),
    tips.map((tip) => { const box = { class: "tip", x: right + 14, y: n1(tip.y - 20), width: 40, height: 40 }; return tip.q.key === "all" ? trolley(box) : pic(drawn(tip.q.key), box); }));
  return { drawing, x, y, left, right };
}
export function numbers(b: Book, v: View, from: number, lines: Line[]): Child {
  const { t, when, months } = b;
  return h("div", { class: "nums" }, h("table", {}, h("tbody", {},
    h("tr", {}, h("th", {}, t("Month", "月")), lines.map((q) => [h("th", {}, q.key === "all" ? t("Together", "合計") : b.name(q.key)), q.US && h("th", {}, t("in the US", "アメリカ"), unlike(b, q) && t(", not the same kind", "（種類は別）"))])),
    months.map((_, i) => i).filter((i) => i >= from).reverse().map((i) => h("tr", {}, h("td", {}, when(i)), lines.map((q) => { const start = v.measure === "chg" ? broke(q, i) : undefined;
      return [h("td", {}, say(b, v, figure(b, v, q, i)), start !== undefined && t(` since ${when(start)}`, `（${when(start)}から）`)), q.US && h("td", {}, say(b, v, q.US[i]))]; }))))));
}
export const notes = (b: Book, on: string[]): Child => [
  h("p", {}, b.t(`Prices in Tokyo, tax included, from the national survey. US prices are city averages${b.site.taxesTold ? " before sales tax" : ""}, turned into yen at each month's rate; in "Change" they stay in dollars.${b.site.taxesTold ? "" : " Whether US food prices include sales tax is not confirmed here."}`, `東京都区部の税込み価格です（小売物価統計調査）。アメリカは${b.site.taxesTold ? "売上税を含まない" : ""}都市平均で、その月の為替レートで円にしています。「変化率」ではドルのまま比べます。${b.site.taxesTold ? "" : "アメリカの食品の値段に売上税が含まれるかどうかは、このサイトでは確認できていません。"}`)),
  on.filter((id) => id !== "yen").slice(0, 6).map((id) => h("p", {}, h("b", {}, `${b.name(id)}${b.t(", ", " ")}${b.amount(id)}${b.t(".", "")}`), " ", b.thing(id).note[b.lang]))];

/** Everything at once, with or without script: the price now, and its change in a year and against 2019. */
const list = (b: Book): Child => {
  const { t, last } = b, moved = (id: string, back: Back): Child => {
    const by = b.change(id, last, back); if (by === null) return h("td", {}, "–");
    return b.same(id, last, back) ? h("td", {}, pct(by)) : h("td", { class: "other" }, t("item changed", "品目変更"));
  };
  return h("section", { class: "every" }, h("h2", {}, t<Child>(`All ${b.ids.length} things in ${b.whenLong(last)}`, b.ph(`${b.whenLong(last)}の|${b.ids.length}品すべて`))),
    h("table", {}, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, t("In Tokyo", "東京")), h("th", { scope: "col" }, t("Price", "値段")), h("th", { scope: "col" }, t("In a year", "1年前比")), h("th", { scope: "col" }, t("Since 2019", "2019年比")))),
      h("tbody", {}, b.ids.map((id) => h("tr", {}, h("th", { scope: "row" }, pic(id), h("span", {}, b.name(id), h("small", {}, b.amount(id)))), h("td", {}, b.price(id, last) === null ? "–" : b.yen(b.price(id, last)!)), moved(id, 12), moved(id, "2019"))))));
};

export function prices(b: Book): Child {
  const { t } = b, v = readView(b, {}), { from, lines } = linesOf(b, v);
  return [
    h("div", { class: "shelf" }, known(b).map((id) => h("button", { class: "thing", "data-id": id, "aria-label": `${b.name(id)}, ${b.amount(id)}`, "aria-pressed": String(v.on.includes(id)) }, pic(drawn(id)), h("span", {}, `${b.name(id)}${t(", ", " ")}${b.amount(id)}`))), h("button", { class: "i", "aria-label": t("About these prices", "この値段について") }, "i")),
    h("section", { class: "explore" }, h("div", { class: "read" }, read(b, v, lines)), h("div", { class: "plot", tabindex: 0, role: "application", "aria-label": t("Chart. The left and right arrow keys move through the months.", "グラフ。左右の矢印キーで月を移動できます。") }, chart(b, v, from, lines, 1150, 690).drawing)),
    h("div", { class: "bar" }, h("div", { class: "seg" }, h("button", { "data-m": "chg", "aria-pressed": "true" }, t("Change", "変化率")), h("button", { "data-m": "yen", "aria-pressed": "false" }, t("Yen", "円"))),
      h("label", { class: "when" }, t("Since ", ""), h("output", {}, t("2019", "2019年から")), h("input", { type: "range", min: YEARS[0], max: YEARS[1], value: v.since, "aria-label": t("First year", "はじめの年") })),
      h("button", { class: "alt addup" }, t("Add them up", "合計する")), h("button", { class: "alt us" }, t("Add the US", "アメリカも見る")), h("button", { class: "alt push playit" }, t("Play the years", "年ごとの動きを再生")), h("button", { class: "alt tab" }, t("Numbers", "数字で見る"))),
    list(b)];
}
