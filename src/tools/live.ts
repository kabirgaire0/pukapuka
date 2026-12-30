// Brings the page of a tool to life. What is kept, and where: keep.ts.
import { $, $$, calm, lang, put } from "../scripts/dom.ts";
import { cursorAt, cursorOf, flatten, paint, type Chart } from "./chart.ts";
import { begin, remember, type Given } from "./keep.ts";
import { headline, LOAN_CURSOR, scaleOf, slider, towerSizes } from "./page.ts";
import { speak } from "./say.ts";
import { changeOf, dialsOf, emptyBasket, inflation, invest, loanResult, nearest, readBack, readSpending, sameAs, savings, startOf, WORDS, writeSpending, type Dial, type Entries, type Figures, type Household, type Result, type Spending, type OwnId } from "./tools.ts";

const root = $(".t-tool"), id = root.dataset.tool as OwnId, fig = JSON.parse(root.dataset.figures!) as Figures;
const S = speak(lang);

// ---- Movement: numbers walk to where they belong
function glide(render: (at: number[]) => void) {
  let at: number[] | null = null, aim: number[] = [], on = 0;
  const step = () => { on = 0; let far = false; at = at!.map((v, i) => { const d = aim[i]! - v; if (Math.abs(d) <= Math.abs(aim[i]!) * 0.0008 + 1e-6) return aim[i]!; far = true; return v + d * 0.24; }); render(at); if (far) on = requestAnimationFrame(step); };
  return (to: number[]) => { aim = to; if (calm || !at || at.length !== to.length) { cancelAnimationFrame(on); on = 0; at = [...to]; render(at); } else if (!on) on = requestAnimationFrame(step); };
}

// ---- The chart
function plot(cursor: number | null, onCursor?: (at: number) => void) {
  const box = $(".t-plotbox"), svg = $<SVGElement>(".t-plot"); let chart: Chart, last: number[] | null = null;
  svg.setAttribute("role", "slider"); svg.setAttribute("tabindex", "0"); svg.setAttribute("aria-label", WORDS[lang][id === "inflation" ? "month" : "year"]); svg.setAttribute("aria-valuemin", "0");
  const render = () => {
    const { width, height } = box.getBoundingClientRect();
    if (!last || !width) return;
    const { parts, told, at, last: end } = paint(chart, last, width, height, cursor);
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`); put(svg, parts);
    svg.setAttribute("aria-valuemax", String(end)); svg.setAttribute("aria-valuenow", String(at)); svg.setAttribute("aria-valuetext", told);
  };
  const walk = glide((at) => { last = at; render(); }), at = () => cursorOf(chart, cursor), again = () => { render(); onCursor?.(at()); };
  const move = (e: PointerEvent) => { const { left, width } = box.getBoundingClientRect(), to = cursorAt(chart, width, e.clientX - left); cursor = to === cursorOf(chart, null) ? null : to; again(); };
  svg.addEventListener("pointermove", move); svg.addEventListener("pointerdown", move);
  svg.addEventListener("keydown", (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); cursor = cursorOf(chart, at() + d); again(); } });
  new ResizeObserver(render).observe(box);
  return (next: Chart) => { chart = next; walk(flatten(next)); onCursor?.(at()); };
}

const h1 = $("h1"), say = (text: string) => put(h1, headline(text, lang));
const press = (name: string, on: (value: string) => boolean) => $$(`[data-choice="${name}"] button`).forEach((b) => b.setAttribute("aria-pressed", String(on(b.dataset.value!))));
const choose = (name: string, then: (value: string) => void) => $$(`[data-choice="${name}"] button`).forEach((b) => { b.onclick = () => then(b.dataset.value!); });

/** Gives each tool a function that takes entries, from the address, from this device or none, and shows them. */
function ownInflation() {
  let W: Spending = {}, years = 5, scale = 1;
  const show = plot(null), columns = $$(".t-col"), wide = () => innerWidth > 820, fit = () => { scale = scaleOf(W); };
  function draw() {
    for (const c of columns) {
      const group = fig.groups.find((g) => g.id === c.dataset.id)!, spent = W[group.id]!, part = Math.min(100, (spent / scale) * 100), change = S.signed(changeOf(group, years), 0);
      c.style.setProperty("--h", `${part}%`); c.classList.toggle("high", part > 72); $("b", c).textContent = S.yen(spent); $(".rise", c).textContent = change;
      c.setAttribute("aria-valuenow", String(spent)); c.setAttribute("aria-valuetext", `${S.yen(spent)}${WORDS[lang].change}${change}`);
    }
    $(".t-cols").classList.toggle("big", Object.values(W).some((yen) => yen >= 100_000)); press("who", (kind) => sameAs(fig, W, kind as Household)); press("y", (y) => Number(y) === years);
    remember({ y: years, w: writeSpending(fig, W) });
    const r = inflation(W, years, lang, fig);
    $<SVGElement>(".t-plot").style.visibility = r ? "" : "hidden"; // no basket, no line
    if (!r) { say(emptyBasket(lang)); return; }
    say(r.headline); show(r.chart);
  }
  for (const c of columns) {
    const kind = c.dataset.id!, room = $(".room", c); let held = false;
    const set = (yen: number) => { W[kind] = Math.max(0, Math.min(500_000, yen)); };
    const pull = (e: PointerEvent) => { const r = room.getBoundingClientRect(), share = wide() ? (r.bottom - e.clientY) / r.height : (e.clientX - r.left) / r.width; set(Math.round((share * scale) / 1000) * 1000); draw(); };
    const drop = () => { if (held) { held = false; fit(); draw(); } };
    c.addEventListener("pointerdown", (e) => { held = true; try { c.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ } pull(e); });
    c.addEventListener("pointermove", (e) => { if (held) pull(e); }); c.addEventListener("pointerup", drop); c.addEventListener("pointercancel", drop);
    c.addEventListener("keydown", (e) => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); set(W[kind]! + d * 1000); fit(); draw(); } });
  }
  choose("y", (y) => { years = Number(y); draw(); }); choose("who", (kind) => { W = startOf(fig, kind as Household); fit(); draw(); });
  return (given: Given) => { W = readSpending(fig, given.w); years = readBack(fig, given.y); fit(); draw(); };
}

function withDials(list: Dial[], result: (V: Entries, real: boolean) => Result, cursor: number | null = null, extra?: { at?(r: Result, year: number): void; show?(r: Result): void }) {
  const V: Entries = {}; let real = true, r: Result | null = null; const switched = $$('[data-choice="t"]').length > 0;
  const show = plot(cursor, (year) => { if (r) extra?.at?.(r, year); });
  const inputs = list.map((dial) => ({ dial, input: $<HTMLInputElement>(`input[name="${dial.key}"]`) }));
  const set = (dial: Dial, input: HTMLInputElement) => { const at = Number(input.value), value = dial.steps[at]!; V[dial.key] = value; put(input.previousElementSibling!, slider(dial, value)); input.style.setProperty("--p", `${(at / (dial.steps.length - 1)) * 100}%`); input.setAttribute("aria-valuetext", dial.show(value).join(" ")); };
  const draw = () => { r = result(V, real); say(r.headline); extra?.show?.(r); show(r.chart); press("t", (t) => (t === "1") === real); remember(switched ? { ...V, t: real ? 1 : 0 } : { ...V }); };
  for (const { dial, input } of inputs) input.addEventListener("input", () => { set(dial, input); draw(); });
  choose("t", (t) => { real = t === "1"; draw(); });
  return (given: Given) => { for (const { dial, input } of inputs) { input.value = String(nearest(dial, given[dial.key])); set(dial, input); } real = String(given.t) !== "0"; draw(); };
}

function start(): (given: Given) => void {
  if (id === "inflation") return ownInflation();
  const list = dialsOf(id, lang, fig);
  if (id === "savings") {
    const title = $(".t-hundred h2"), crate = $$(".t-crate i"); crate.forEach((c, k) => { c.style.transitionDelay = `${(k % 10) * 14}ms`; });
    return withDials(list, (V, real) => savings(V, real, lang, fig), null, { at: (r, year) => { const { left, title: text } = r.cartons!(year); title.textContent = text; crate.forEach((c, k) => c.classList.toggle("off", k >= left)); } });
  }
  if (id === "invest") return withDials(list, (V, real) => invest(V, real, lang, fig));
  const towers = $$(".t-tower"), walk = glide(([a, b]) => towerSizes(a!, b!).forEach((size, i) => { const t = towers[i]!; $("b", t).textContent = S.yen(i ? b! : a!); t.style.setProperty("--h", `${size.h}%`); $(".t-more", t).style.setProperty("--m", `${size.m}%`); }));
  return withDials(list, (V) => loanResult(V, lang, fig), LOAN_CURSOR, { show: (r) => { r.towers!.forEach(({ label }, i) => { $("span", towers[i]!).textContent = label; }); walk(r.towers!.map(({ yen }) => yen)); } });
}

begin(id === "inflation" ? ["y", "w"] : [...dialsOf(id, lang, fig).map(({ key }) => key), "t"], start());
