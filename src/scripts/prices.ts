import site from "virtual:site";
import { book } from "../lib/book.ts";
import { clamp } from "../lib/words.ts";
import { chart, linesOf, notes, numbers, queryOf, read, readView, together, type Chart, type Line, YEARS } from "../views/prices.ts";
import { $, $$, keepOnSwitch, kept, lang, openInfo, put, readQuery, setQuery } from "./dom.ts";

const b = book(site, lang), { t, last } = b, v = readView(b, readQuery());
if (typeof kept.at === "number") v.at = clamp(Math.trunc(kept.at), 0, last);
v.table = kept.table === true;
const plot = $(".plot"), panel = $(".read"), play = $(".playit"), things = $$(".thing"), units = $$(".seg button"), slider = $<HTMLInputElement>(".when input");
let from = 0, lines: Line[] = [], c: Chart, timer = 0;

/** The month: its figures, the upright line and the dots. */
function tell(): void {
  put(panel, read(b, v, lines)); if (v.table) return;
  lines.forEach((q, k) => { const dot = $<SVGElement>(`.d${k}`, plot), p = q.JP[v.at]; dot.style.display = p == null ? "none" : ""; if (p != null) { dot.setAttribute("cx", String(c.x(v.at))); dot.setAttribute("cy", String(c.y(p))); } });
  $(".cross", plot).setAttribute("d", `M${c.x(v.at)} 14V${plot.clientHeight - 44}`);
}
function paint(): void {
  ({ from, lines } = linesOf(b, v)); v.at = clamp(v.at, from, last);
  c = chart(b, v, from, lines, plot.clientWidth, plot.clientHeight); put(plot, v.table ? numbers(b, v, from, lines) : c.drawing);
  things.forEach((x) => x.setAttribute("aria-pressed", String(v.on.includes(x.dataset.id!)))); units.forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.m === v.measure)));
  $(".when output").textContent = t(String(v.since), `${v.since}年から`); slider.value = String(v.since);
  $(".tab").textContent = v.table ? t("Chart", "グラフ") : t("Numbers", "数字で見る"); $(".us").textContent = v.us ? t("Hide the US", "アメリカを消す") : t("Add the US", "アメリカも見る");
  const add = $<HTMLButtonElement>(".addup"); add.textContent = together(v) ? t("One by one", "1つずつ") : t("Add them up", "合計する"); add.disabled = v.on.length < 2 || v.on.length > 4;
  setQuery(queryOf(v)); tell();
}
const window_ = (width: number): void => plot.querySelector("#cut rect")?.setAttribute("width", String(width));
function halt(): void { clearInterval(timer); timer = 0; window_(9999); play.textContent = t("Play the years", "年ごとの動きを再生"); }
const then = (change: () => void) => (): void => { halt(); change(); paint(); };

things.forEach((x) => x.addEventListener("click", then(() => {
  const id = x.dataset.id!; if (!v.on.includes(id)) v.on = [...v.on, id]; else if (v.on.length > 1) v.on = v.on.filter((z) => z !== id);
  if (v.on.length < 2) v.sum = false;
})));
units.forEach((x) => x.addEventListener("click", then(() => { v.measure = x.dataset.m === "yen" ? "yen" : "chg"; })));
slider.addEventListener("input", then(() => { v.since = clamp(slider.valueAsNumber, ...YEARS); }));
$(".addup").addEventListener("click", then(() => { v.sum = !v.sum; }));
$(".us").addEventListener("click", then(() => { v.us = !v.us; }));
$(".tab").addEventListener("click", then(() => { v.table = !v.table; }));

const point = (e: PointerEvent): void => { if (timer || v.table) return; const box = plot.getBoundingClientRect(); v.at = clamp(Math.round(((e.clientX - box.left - c.left) / (c.right - c.left)) * (last - from)) + from, from, last); tell(); };
plot.addEventListener("pointermove", point); plot.addEventListener("pointerdown", (e) => { halt(); point(e); });
plot.addEventListener("keydown", (e) => { const k = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0; if (!k) return; e.preventDefault(); halt(); v.at = clamp(v.at + k, from, last); tell(); });
play.addEventListener("click", () => {
  if (timer) return halt();
  if (v.table) { v.table = false; paint(); }
  v.at = from; play.textContent = t("Stop", "止める");
  timer = window.setInterval(() => { tell(); window_(c.x(v.at)); if (v.at >= last) halt(); else v.at++; }, 60);
});
$(".shelf .i").addEventListener("click", () => openInfo(notes(b, v.on)));
keepOnSwitch(() => ({ at: v.at, table: v.table }));
addEventListener("resize", paint);
paint();
