// Brings "What is left of my pay" to life.
import { todayInJapan } from "../lib/coming.ts";
import { $, $$, calm, lang, put } from "../scripts/dom.ts";
import { begin, remember, type Given } from "./keep.ts";
import { headline } from "./page.ts";
import { clean, curvePicture, detail, find, headlineOf, hops, KEYS, notePicture, payPicture, range, speech, typed, whoOf, whom, why, type Entries, type Picture } from "./takehome.ts";
import { everyTen, MAX, MIN, nextTen, PARTS, takeHome, TEN, type Cut, type Fall } from "./takehome-math.ts";

const { num, man } = speech(lang), slider = $<HTMLInputElement>("input[type=range]"), exact = $<HTMLInputElement>("#exact"), hint = $(".exact small");
let S: Entries = clean({}), shown: (Cut & { pay: number }) | null = null, frame = 0, known = "", every: Fall[] = [];

function paint(id: string, picture: (W: number, H: number) => Picture): void {
  const svg = $<SVGElement>(id), { width, height } = svg.getBoundingClientRect(); if (!width || !height) return;
  const { parts, told } = picture(width, height); svg.setAttribute("viewBox", `0 0 ${width} ${height}`); svg.setAttribute("aria-label", told); put(svg, parts);
}
/** The block glides to its new cut. */
function pay(): void {
  const goal = { ...takeHome(whoOf(S)), pay: S.p }, from = shown ?? goal, start = performance.now(); cancelAnimationFrame(frame);
  const step = (now: number) => {
    const k = calm || !shown ? 1 : Math.max(0, Math.min(1, (now - start) / 260)), e = 1 - (1 - k) ** 3, at = { ...goal };
    if (k < 1) for (const key of [...PARTS, "left", "pay"] as const) at[key] = from[key] + (goal[key] - from[key]) * e;
    shown = at; paint("#t-pay", (W, H) => payPicture(at, at.pay, S, lang, W, H)); if (k < 1) frame = requestAnimationFrame(step);
  };
  step(start);
}
function draw(): void {
  const who = whoOf(S), of = `${S.a}${S.d}`; if (of !== known) { known = of; every = everyTen(who); $(".t-find").textContent = find(every, lang); }
  put($("h1"), headline(headlineOf(S, lang), lang)); $(".t-next h2").textContent = why(nextTen(who), lang); put($("#t-why"), detail(S, lang));
  slider.value = String(S.p); slider.style.setProperty("--p", `${((S.p - MIN) / (MAX - MIN)) * 100}%`); slider.setAttribute("aria-valuetext", man(S.p)); exact.value = num(S.p);
  for (const key of ["a", "d", "u"] as const) for (const b of $$(`[data-choice="${key}"] button`)) b.setAttribute("aria-pressed", String(b.dataset.value === String(S[key])));
  for (const b of $$(".edge")) b.setAttribute("aria-pressed", String(Number(b.dataset.p) === S.p));
  const buttons = $$<HTMLButtonElement>(".hop button"); hops(S, every, lang).forEach(({ pay: to, label }, i) => { const b = buttons[i]!; b.disabled = to === null; b.textContent = label; b.onclick = () => { if (to !== null) change({ p: to }); }; });
  paint("#t-note", (W, H) => notePicture(S, lang, W, H)); paint("#t-curve", (W, H) => curvePicture(S, every, lang, W, H)); pay();
}
function change(some: Given): void { S = clean({ ...S, ...some }); hint.textContent = ""; remember({ ...S }); draw(); }

slider.oninput = () => change({ p: slider.value });
/** Outside the limits it goes to the nearer one, and says so. */
exact.onchange = () => { const v = typed(exact.value), p = v === null ? S.p : Math.max(MIN, Math.min(MAX, v)); change({ p }); if (p !== v) hint.textContent = range(lang); };
exact.onkeydown = (e) => { if (e.key === "Enter") exact.blur(); };
for (const key of ["a", "d", "u"]) for (const b of $$(`[data-choice="${key}"] button`)) b.onclick = () => change({ [key]: b.dataset.value });
for (const b of $$(".edge")) b.onclick = () => change({ p: b.dataset.p });
const curve = $<SVGElement>("#t-curve"), pull = (e: PointerEvent) => { const { left, width } = curve.getBoundingClientRect(); change({ p: Math.round((MIN + Math.max(0, Math.min(1, (e.clientX - left) / width)) * (MAX - MIN)) / TEN) * TEN }); };
curve.onpointerdown = (e) => { try { curve.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ } pull(e); };
curve.onpointermove = (e) => { if (e.buttons) pull(e); };

$(".t-whom").textContent = whom(lang, todayInJapan()); // the page may be older than its last build
begin(KEYS, (given) => { S = clean(given); hint.textContent = ""; remember({ ...S }); draw(); });
new ResizeObserver(() => { shown = null; draw(); }).observe($(".t-take"));
const tabs = $(".t-nav"); void document.fonts.ready.then(() => { tabs.scrollLeft = tabs.scrollWidth; });
