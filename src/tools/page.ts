// The pages of the tools as nodes, with their starting result: what the build writes and live.ts then moves.
import { pic } from "../lib/art.ts";
import { h, parse, type Child, type El } from "../lib/nodes.ts";
import { cursorOf, flatten, paint, type Chart } from "./chart.ts";
import { TOOLS } from "./list.ts";
import { pieces, speak, type Lang } from "./say.ts";
import { backs, changeOf, dialsOf, entriesOf, inflation, invest, kindName, loanResult, nearest, notes, readBack, sameAs, savings, startOf, tiles, WORDS, type Dial, type Entries, type Figures, type Household, type OwnId, type Result, type ToolId } from "./tools.ts";

const I = "#17104A";
/** Pictures for the kinds of spending that no thing on the board stands for. */
const DRAWN: Record<string, El[]> = Object.fromEntries(Object.entries({
  furniture: `<path d="M14 12h36v26H14z" fill="#E88B3A"/><path d="M8 28h10v12h28V28h10v22H8z" fill="#C4702B"/><path d="M12 50h6v7h-6zM46 50h6v7h-6z" fill="${I}"/>`,
  clothes: `<path d="M22 9l-16 10 7 13 7-4v28h24V28l7 4 7-13L42 9c-3 7-17 7-20 0z" fill="#2F9BE8"/><path d="M22 9c3 7 17 7 20 0l4 2.500C41 21 23 21 18 11.500z" fill="${I}"/>`,
  health: `<rect x="7" y="16" width="50" height="38" rx="5" fill="#fff"/><path d="M24 16V9h16v7h-5v-2h-6v2z" fill="${I}"/><path d="M28 23h8v8h8v8h-8v8h-8v-8h-8v-8h8z" fill="#F0452E"/>`,
  transport: `<rect x="12" y="7" width="40" height="44" rx="8" fill="#12A67C"/><path d="M17 14h30v16H17z" fill="#DDF0FF"/><circle cx="21" cy="41" r="4" fill="#FFC21A"/><circle cx="43" cy="41" r="4" fill="#FFC21A"/><path d="M18 51l-6 8M46 51l6 8" stroke="${I}" stroke-width="5"/>`,
  education: `<path d="M6 14c10-4 19-3 26 2 7-5 16-6 26-2v36c-10-4-19-3-26 2-7-5-16-6-26-2z" fill="#8D7BE0"/><path d="M11 18c8-2 14-1 19 3v25c-6-3-12-4-19-2zM53 18c-8-2-14-1-19 3v25c6-3 12-4 19-2z" fill="#fff"/>`,
  leisure: `<path d="M8 22h48v9a5 5 0 0 0 0 10v9H8v-9a5 5 0 0 0 0-10z" fill="#FF8FA6"/><path d="M32 26l3 7 7 .6-5 5 1.500 7-6.500-4-6.500 4 1.500-7-5-5 7-.6z" fill="#fff"/>`,
  other: `<path d="M12 24h40l4 32H8z" fill="#FF8FA6"/><path d="M22 28v-8c0-13 20-13 20 0v8" fill="none" stroke="${I}" stroke-width="5"/>`,
}).map(([id, drawing]) => [id, parse(drawing)]));
const STAND: Record<string, string> = { food: "bread", housing: "house", utilities: "electricity" };
const kindPic = (id: string): El => (DRAWN[id] ? h("svg", { viewBox: "0 0 64 64", "aria-hidden": "true" }, DRAWN[id]) : pic(STAND[id] ?? "yen"));

/** A headline of say.ts as nodes. In Japanese each phrase stays on one line. */
export const headline = (text: string, lang: Lang): Child[] => pieces(text).map((line, i) => [i > 0 && h("br"), line.map((phrase) => {
  const words = phrase.map(({ text: part, mark }) => (mark ? h("b", {}, part) : part));
  return lang === "ja" ? h("span", { class: "t-w" }, words) : words;
})]);

const v = (percent: number): string => `v${Math.round(Math.max(0, Math.min(100, percent)))}`;
export const addressOf = (lang: Lang, id?: ToolId) => `/${lang}/tools/${id ? `${id}/` : ""}`;

export const top = (id: ToolId, lang: Lang, head: string, more?: Child) => h("div", { class: "t-top" }, h("h1", { "aria-live": "polite" }, headline(head, lang)),
  h("nav", { class: "t-nav", "aria-label": WORDS[lang].tools }, TOOLS.map((one) => h("a", { href: addressOf(lang, one), "aria-current": one === id ? "page" : undefined }, WORDS[lang][one]))), more);

const foot = (lang: Lang, ...switches: Child[]) => {
  const W = WORDS[lang];
  return [h("div", { class: "t-foot" }, switches, h("button", { class: "t-reset", type: "button" }, W.reset), h("span", {}, W.advice), h("button", { class: "i", type: "button", "data-info": "", "aria-label": W.note }, "i")),
    h("noscript", {}, h("p", { class: "t-foot" }, W.script))];
};
/** What stands behind the "i". */
export const notesOf = (id: OwnId, lang: Lang, fig: Figures): Child => notes(id, lang, fig).map((text) => h("p", {}, text));
export const seg = (name: string, list: [value: string | number, text: string, on: boolean][]) => h("div", { class: "seg", "data-choice": name }, list.map(([value, text, on]) => h("button", { type: "button", "data-value": value, "aria-pressed": String(on) }, text)));
const money = (lang: Lang) => seg("t", [[1, WORDS[lang].today, true], [0, WORDS[lang].then, false]]);

/** The build does not know the size of the reader's screen: the chart is drawn at a middle one, and live.ts draws it anew. */
function plot(chart: Chart, cursor: number | null = null): El {
  const [W, H] = [760, 480], { parts, told } = paint(chart, flatten(chart), W, H, cursor);
  return h("svg", { class: "t-plot", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": told }, parts);
}
export const slider = (dial: Dial, value: number) => { const [big, small] = dial.show(value); return [big, small !== undefined && h("small", {}, small)]; };
const dials = (list: Dial[], entries: Entries) => h("div", { class: list.length > 5 ? "t-dials t-lots" : "t-dials" }, list.map((dial) => {
  const at = nearest(dial, entries[dial.key]), last = dial.steps.length - 1;
  return h("label", { class: "t-dial" }, h("span", {}, dial.label), h("output", {}, slider(dial, dial.steps[at]!)),
    h("input", { type: "range", name: dial.key, min: 0, max: last, step: 1, value: at, class: v((at / last) * 100), "aria-valuetext": dial.show(dial.steps[at]!).join(" ") }));
}));

export const LOAN_CURSOR = 10;
/** How high the columns can go: a fifth more than the highest, and never less than ¥40,000. */
export const scaleOf = (W: Record<string, number>) => Math.max(40_000, Math.ceil((Math.max(...Object.values(W)) * 1.22) / 5000) * 5000);

function own(lang: Lang, fig: Figures): Child[] {
  const { yen, signed, years: say } = speak(lang), T = WORDS[lang], W = startOf(fig, "alone"), back = readBack(fig, undefined), r = inflation(W, back, lang, fig)!, scale = scaleOf(W);
  const columns = fig.groups.map((group) => {
    const { id } = group, spent = W[id]!, part = (spent / scale) * 100, change = signed(changeOf(group, back), 0);
    return h("div", { class: `t-col ${v(part)}${part > 72 ? " high" : ""}`, "data-id": id, "aria-label": `${kindName(id, lang)}${T.spent}`, "aria-valuemin": 0, "aria-valuemax": 500_000, "aria-valuenow": spent, "aria-valuetext": `${yen(spent)}${T.change}${change}`, role: "slider", tabindex: 0 },
      h("div", { class: "rise" }, change), h("div", { class: "room" }, h("div", { class: "fill" }), kindPic(id)), h("div", { class: "foot" }, h("b", {}, yen(spent)), h("span", {}, kindName(id, lang))));
  });
  const who = (kind: Household) => [kind, T[kind], sameAs(fig, W, kind)] as [string, string, boolean];
  return [top("inflation", lang, r.headline), h("div", { class: "t-band t-own" }, h("div", { class: "t-white t-cols" }, columns), h("div", { class: "t-fill dark t-plotbox" }, plot(r.chart))),
    foot(lang, seg("y", backs(fig).map((y) => [y, say(y), y === back])), seg("who", [who("alone"), who("two_or_more")]))];
}

function saved(lang: Lang, fig: Figures): Child[] {
  const list = dialsOf("savings", lang, fig), V = entriesOf(list), r = savings(V, true, lang, fig), { left, title } = r.cartons!(V.y!), milk = pic("milk");
  return [top("savings", lang, r.headline), h("svg", { class: "t-defs", "aria-hidden": "true" }, h("symbol", { id: "carton", viewBox: "0 0 64 64" }, milk.kids)),
    h("div", { class: "t-band t-save" }, h("div", { class: "t-fill violet t-plotbox" }, plot(r.chart)), h("div", { class: "t-white t-hundred" }, h("h2", {}, title),
      h("div", { class: "t-crate", "aria-hidden": "true" }, Array.from({ length: 100 }, (_, k) => h("i", { class: k >= left ? "off" : undefined }, h("svg", {}, h("use", { href: "#carton" }))))))),
    dials(list, V), foot(lang, money(lang))];
}

function planned(lang: Lang, fig: Figures): Child[] {
  const list = dialsOf("invest", lang, fig), V = entriesOf(list), r = invest(V, true, lang, fig);
  return [top("invest", lang, r.headline), h("div", { class: "t-band t-plan" }, h("p", { class: "t-fill green t-say" }, WORDS[lang].below), h("div", { class: "t-fill green t-plotbox" }, plot(r.chart))), dials(list, V), foot(lang, money(lang))];
}

/** How high the two towers stand, and how much of each is more than the other. */
export const towerSizes = (a: number, b: number) => { const max = Math.max(a, b); return [{ h: (a / max) * 72, m: 0 }, { h: (b / max) * 72, m: Math.max(0, ((b - a) / b) * 100) }] as const; };
function lent(lang: Lang, fig: Figures): Child[] {
  const list = dialsOf("loan", lang, fig), V = entriesOf(list), r = loanResult(V, lang, fig), [before, after] = r.towers as [{ label: string; yen: number }, { label: string; yen: number }], sizes = towerSizes(before.yen, after.yen);
  return [top("loan", lang, r.headline), h("div", { class: "t-band t-loan" },
    h("div", { class: "t-white t-towers" }, [before, after].map(({ label, yen }, i) => h("div", { class: `t-tower ${v(sizes[i]!.h)}` }, h("span", {}, label), h("b", {}, speak(lang).yen(yen)), h("div", { class: "t-block" }, h("div", { class: `t-more ${v(sizes[i]!.m)}` }))))),
    h("div", { class: "t-fill dark t-plotbox" }, plot(r.chart, cursorOf(r.chart, LOAN_CURSOR)))), dials(list, V), foot(lang)];
}

const PAGES: Record<OwnId, (lang: Lang, fig: Figures) => Child[]> = { inflation: own, savings: saved, invest: planned, loan: lent };
export const toolPage = (id: OwnId, lang: Lang, fig: Figures): Child[] => PAGES[id](lang, fig);
/** The result of the starting values, for the page's title and description. */
export function startResult(id: OwnId, lang: Lang, fig: Figures): Result {
  if (id === "inflation") return inflation(startOf(fig, "alone"), readBack(fig, undefined), lang, fig)!;
  const V = entriesOf(dialsOf(id, lang, fig));
  return id === "savings" ? savings(V, true, lang, fig) : id === "invest" ? invest(V, true, lang, fig) : loanResult(V, lang, fig);
}
/** The script gets only what it needs: the long rows of the index belong to one tool alone. */
export const figuresFor = (id: OwnId, fig: Figures): Figures => (id === "inflation" ? fig : { ...fig, months: fig.months.slice(-1), all: [], groups: [], spending: { year: fig.spending.year, alone: {}, two_or_more: {} } });
export { kindPic };
