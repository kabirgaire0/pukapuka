import site from "virtual:site";
import { pic } from "../lib/art.ts";
import { book, START, type Back } from "../lib/book.ts";
import { h } from "../lib/nodes.ts";
import { clamp, pct } from "../lib/words.ts";
import { basketWords, headline, hill, label, later, sinceLast, spoken, waterline, why } from "../views/home.ts";
import { $, $$, calm, keepOnSwitch, kept, lang, make, put, store, visit } from "./dom.ts";

const b = book(site, lang), { last } = b;
const BACK: Record<string, Back> = { "1": 1, "12": 12, "2019": "2019" };
let back: Back = BACK[String(kept.back)] ?? 12;

// The sky: height is the change in per cent, one scale above and below the water.
const sky = $(".sky"), ups = $$<HTMLAnchorElement>(".up"), segments = $$(".air .seg button");
ups.forEach((up) => up.style.setProperty("--i", up.dataset.n!));
function float(): void {
  const r = b.ranked(last, back).filter((x) => x.same), { low, high } = b.ends(last, back), w = sky.clientWidth, tall = sky.clientHeight, small = w < 600;
  const top = Math.max(r.at(-1)!.by, 2), bottom = Math.min(r[0]!.by, -1), headroom = small ? 86 : 118, foot = small ? 72 : 56, k = (tall - headroom - foot) / (top - bottom), zero = headroom + top * k, size = small ? 30 : 50;
  const step = [1, 2, 5, 10, 20, 25, 50, 100].find((s) => s * k >= 52) ?? 200, ticks: number[] = []; for (let v = Math.ceil(bottom / step) * step; v <= top + 0.01; v += step) if (v) ticks.push(v);
  $(".sea").style.top = `${zero}px`; $(".sea span").textContent = waterline(b, back, small);
  const lines = $(".lines"); put(lines, ticks.map((v) => h("i", {}, h("span", {}, pct(v))))); $$("i", lines).forEach((line, i) => { line.style.top = `${zero - ticks[i]! * k}px`; });
  for (const up of ups) {
    const n = r.findIndex((x) => x.id === up.dataset.id), x = r[n]; up.hidden = !x; if (!x) continue;
    const left = (small ? 44 : 70) + ((w - (small ? 74 : 150)) * n) / (r.length - 1);
    up.style.transform = `translate(${left - size / 2}px,${zero - x.by * k - size / 2}px)`; up.style.zIndex = String(n + 1);
    up.classList.toggle("sunk", x.by < -0.5); up.classList.toggle("flat", Math.abs(x.by) <= 0.5); up.classList.toggle("said", x.id === high.id || x.id === low.id);
    $("b", up).textContent = label(b, x.id, x.by, back); up.setAttribute("aria-label", spoken(b, x.id, x.by, back));
  }
  put($("h1"), headline(b, back)); $(".why").textContent = why(b, back);
  segments.forEach((s) => s.setAttribute("aria-pressed", String(BACK[s.dataset.b!] === back)));
}
segments.forEach((s) => s.addEventListener("click", () => { back = BACK[s.dataset.b!]!; float(); }));

// The dollar: the coin rolls along the line to today.
const slope = $(".hill"); let frame = 0;
function roll(moving: boolean): void {
  cancelAnimationFrame(frame);
  const { drawing, coin } = hill(b, slope.clientWidth, slope.clientHeight); put(slope, drawing);
  if (calm || !moving) return;
  const wheel = $<SVGGElement>(".roll", slope), start = performance.now(), go = (now: number): void => { const p = clamp((now - start) / 2200, 0, 1); wheel.setAttribute("transform", coin((1 - (1 - p) ** 2) * last)); if (p < 1) frame = requestAnimationFrame(go); };
  go(start);
}

// One's own basket.
const stored = store.get("basket"); let basket = Array.isArray(stored) ? b.ids.filter((id) => stored.includes(id)).sort((p, q) => stored.indexOf(p) - stored.indexOf(q)) : START;
const picks = $$(".picks button"), load = $(".load div");
function fill(): void {
  const { sum, eggs, said } = basketWords(b, basket); $(".bask strong").textContent = sum; $(".bask small").textContent = eggs; $(".bask p").textContent = said;
  picks.forEach((p) => p.setAttribute("aria-pressed", String(basket.includes(p.dataset.id!))));
  const lying = $$<SVGElement>("svg", load); lying.forEach((s) => { if (!basket.includes(s.dataset.id!)) s.remove(); });
  basket.filter((id) => !lying.some((s) => s.dataset.id === id)).forEach((id) => load.append(...make(pic(id, { "data-id": id }))));
  load.classList.toggle("lot", basket.length > 8);
}
picks.forEach((p) => p.addEventListener("click", () => { const id = p.dataset.id!; basket = basket.includes(id) ? basket.filter((x) => x !== id) : [...basket, id]; store.set("basket", basket); fill(); }));
fill();

// The newest month of the visit before this one: kept for the tab, so that it is still said after the toggle.
const seen = visit.get("before") ?? store.get("seen"), news = typeof seen === "string" ? sinceLast(b, basket, seen) : "";
visit.set("before", seen ?? b.months[last]); store.set("seen", b.months[last]);
if (news) $(".agenda span").textContent = news;

const slider = $<HTMLInputElement>(".later input"), mark = $(".later u");
mark.style.left = `calc(8px + (100% - 16px) * ${Number(mark.dataset.mark) / 6})`;
const grow = (): void => { const percent = slider.valueAsNumber; $(".later output").textContent = `${percent.toFixed(1)}%`; $(".later strong").textContent = later(b, percent); };
if (typeof kept.percent === "number") slider.valueAsNumber = kept.percent;
slider.addEventListener("input", grow); grow();
keepOnSwitch(() => ({ back, percent: slider.valueAsNumber }));

ups.forEach((up) => { up.style.transform = `translate(${sky.clientWidth / 2}px,${sky.clientHeight * 0.7}px)`; }); sky.getBoundingClientRect();
setTimeout(float, 60); roll(true);
document.fonts.ready.then(() => { float(); roll(true); });
addEventListener("resize", () => { float(); roll(false); });
