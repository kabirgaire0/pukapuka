// "What is left of my pay" without a browser: its words, its three pictures and its page. The build writes them, and
// takehome-live.ts draws the same again for the visitor's own numbers.
import { h, parse, type Child, type El } from "../lib/nodes.ts";
import { seg, top } from "./page.ts";
import { speak, type Lang } from "./say.ts";
import { everyTen, falls, madeGood, MAX, MIN, nextTen, PARTS, raise, takeHome, TEN, type Cut, type Fall, type Next, type Part, type Who } from "./takehome-math.ts";
import { ranOut, YEAR } from "./takehome-rules.ts";
import { WORDS, type Tile } from "./tools.ts";

/** Pay, aged 40 to 64, dependants, by year or month: as in the address. */
export interface Entries { p: number; a: 0 | 1; d: 0 | 1; u: "y" | "m" }
export const KEYS = ["p", "a", "d", "u"];
const START: Entries = { p: 5_000_000, a: 0, d: 0, u: "y" }, RAISE = 1_000_000;
/** An address may hold anything. */
export const clean = (given: Record<string, unknown>): Entries => { const p = Math.round(Number(given.p)); return { p: p >= MIN && p <= MAX ? p : START.p, a: String(given.a) === "1" ? 1 : 0, d: String(given.d) === "1" ? 1 : 0, u: given.u === "m" ? "m" : "y" }; };
export const whoOf = ({ p, a, d }: Entries): Who => ({ pay: p, care: a === 1, dependants: d });
/** 6,655,000, ６６５５０００ and 665.5万 are all the same; null when it is no number. */
export function typed(text: string): number | null { const t = text.normalize("NFKC").replace(/[,\s¥円]/g, ""); return /^\d+(\.\d+)?万?$/.test(t) ? Math.round(parseFloat(t) * (t.endsWith("万") ? 10_000 : 1)) : null; }

const LOOK: Record<Part, [colour: string, en: string, ja: string]> = { health: ["#E0214F", "Health insurance", "健康保険"], pension: ["#6B3FD4", "Pension", "厚生年金"], employment: ["#17104A", "Employment insurance", "雇用保険"], incomeTax: ["#08805E", "Income tax", "所得税"], residentTax: ["#2349E8", "Resident tax", "住民税"] };
const YOU = "#FFC21A", INK = "#17104A";
const round = (v: number, to: number) => Math.round(v / to) * to;

export function speech(lang: Lang) {
  const { ja, tr, num, yen } = speak(lang), plain = (v: number) => yen(Math.abs(v));
  /** 509万円, or in full where that would hide something. */
  const man = (v: number) => (ja && v % TEN === 0 ? `${num(v / TEN)}万円` : yen(v));
  /** A small sum, without a sign. */
  const cut = (v: number) => plain(round(v, Math.abs(v) < TEN ? 10 : 100));
  return { ja, tr, num, yen, man, cut, about: (v: number) => man(round(v, TEN)), signed: (v: number) => (v < 0 ? "−" : "+") + cut(v) };
}

// ---- Words

export const range = (lang: Lang) => speech(lang).tr("¥2,000,000 to ¥20,000,000", "200万〜2,000万円");
export function headlineOf(S: Entries, lang: Lang): string {
  const { ja, man, yen, cut, about } = speech(lang), who = whoOf(S), n = nextTen(who), month = S.u === "m", left = yen(month ? round(takeHome(who).left / 12, 100) : round(takeHome(who).left, 1000)), more = about(raise(who, RAISE).left);
  return ja ? `年収${man(S.p)}の手取りは、|${month ? "月に平均で" : ""}約*${left}*です。\n${n.kind ? `ここで1万円増えると、|手取りは約${cut(n.left)}減ります。` : `年収が100万円増えたら、|届くのは約${more}です。`}`
    : `Of ${man(S.p)} a year, about *${left}* ${month ? "a month " : ""}is left.\n${n.kind ? `¥10,000 more here leaves about ${cut(n.left)} less.` : `Of a raise of ¥1,000,000, about ${more} arrives.`}`;
}
/** For whom the sums hold; once a rule has run out, that too. */
export const whom = (lang: Lang, today: string) => { const { tr } = speech(lang); return ranOut(today)
  ? tr(`Still by the rules of ${YEAR}, some of which have run out: Tokyo employee, no bonus, insured with the Japan Health Insurance Association (協会けんぽ).`, `${YEAR}年の決まりのまま計算しています（期限の過ぎた決まりがあります）。東京の会社員・協会けんぽ・賞与なし。`)
  : tr(`Approximate, for ${YEAR}: Tokyo employee, no bonus, insured with the Japan Health Insurance Association (協会けんぽ).`, `東京の会社員・協会けんぽ・賞与なし・${YEAR}年の決まりで計算した目安です。`); };
/** The heading of the dark tile: at a fall it says why. */
export const why = ({ kind, pension }: Next, lang: Lang) => { const { tr } = speech(lang); return kind === "basic" ? tr("The basic deduction for income tax falls in one step here, in 2026 and 2027.", "2026年分と2027年分は、ここで所得税の基礎控除が一段下がるためです。")
  : kind === "grade" ? (pension ? tr("Health insurance and pension go up a step here.", "ここで健康保険と厚生年金の保険料が一段上がるためです。") : tr("Health insurance goes up a step here.", "ここで健康保険の保険料が一段上がるためです。")) : tr("Where a raise of ¥1,000,000 goes", "100万円の行き先"); };
/** What the "i" adds at a fall. */
export function detail(S: Entries, lang: Lang): Child {
  const { tr, signed, man } = speech(lang), who = whoOf(S), n = nextTen(who); if (!n.kind) return [];
  const again = man(madeGood(who)), tax = signed(n.incomeTax + n.residentTax);
  return h("p", {}, n.kind === "basic" ? tr(`At this pay: income tax ${signed(n.incomeTax)} for the year. At ${again}, as much is left as here.`, `この年収では、1年分の所得税が${signed(n.incomeTax)}。年収${again}で、手取りはここと同じ額に戻ります。`)
    : tr(`At this pay, for the year: health insurance ${signed(n.health)}${n.pension ? `, pension ${signed(n.pension)}` : ""}, taxes ${tax}. At ${again}, as much is left as here.`, `この年収では、1年分で健康保険${signed(n.health)}${n.pension ? `、厚生年金${signed(n.pension)}` : ""}、税金${tax}。年収${again}で、手取りはここと同じ額に戻ります。`));
}
const EVERYONE: Who[] = [false, true].flatMap((care) => [0, 1].map((dependants) => ({ pay: START.p, care, dependants })));
export function notes(lang: Lang): string[] {
  const { tr, yen, man } = speech(lang), all = EVERYONE.map(falls), steps = all[0]!.filter(({ kind }) => kind === "grade").length, most = yen(round(Math.max(...all.flat().map(({ left }) => -left)), 1000)), edges = all[0]!.filter(({ kind }) => kind === "basic").map(({ pay }) => man(pay));
  return [...tr([
    `For an employee in Tokyo insured with the Japan Health Insurance Association (協会けんぽ), paid the same amount in twelve months, without a bonus, other income or other deductions. It uses the rates that hold from April ${YEAR}, for a whole year.`,
    "Health insurance holds care insurance from 40 to 64, and the child support levy that began in April 2026. The employer pays about as much again for insurance and pension; that is not shown.",
    "Resident tax follows a year behind: the tax on this year’s pay is taken from June of the next year. Here it stands beside the pay it belongs to. The dependant is a relative aged 23 to 69 with little or no income. For a spouse the result is the same up to a pay of ¥10.95 million.",
    `Health insurance and pension go up in steps with the monthly pay: at ${steps} places between ¥2 and ¥20 million. Just past a step, a little more pay can leave up to about ${most} a year less, until pay has grown past it. A part of that is pension premium, which counts towards your own pension later.`,
    "The step is normally set once a year from the pay of April to June. A real year therefore mixes steps, and a yearly figure can only be an approximation.",
    `Just above ${edges.join(" and ")}, the basic deduction for income tax falls in one step. That holds for the pay of 2026 and 2027.`,
    "It does not hold for the self-employed, for members of a company’s own health insurance society or of a public service one, or with a bonus. With a high pay and a bonus the result can be off by more than ¥100,000 a year, because the pension has a ceiling of its own for bonuses. Your payslip is what counts.",
    "Not confirmed on an office’s page: how resident tax and employment insurance are rounded, which matters by up to about ¥200 a year. Nor did we find an official example of a whole resident tax to check against.",
  ], [
    `東京で働き、協会けんぽに入っている会社員が、賞与なしで毎月同じ額を受け取る場合の試算です。ほかの収入や控除はないものとします。${YEAR}年4月からの料率を1年分に当てはめています。`,
    "健康保険には、40〜64歳の介護保険料と、2026年4月に始まった子ども・子育て支援金を含みます。健康保険と厚生年金は、会社もほぼ同じ額を払いますが、ここには含みません。",
    "住民税は1年遅れです。今年の収入にかかる税は、翌年6月から引かれます。ここでは、もとになる収入と並べています。扶養家族は、所得がない、または少ない23〜69歳の親族です。配偶者の場合も、年収1,095万円までは同じ結果です。",
    `健康保険と厚生年金の保険料は、月給に応じて段階的に上がります。年収200万〜2,000万円の間に${steps}か所あります。段を越えた直後は、収入が少し増えても、手取りが年に最大で約${most}減ることがあり、さらに収入が増えると元に戻ります。減った分の一部は厚生年金の保険料で、将来の自分の年金額に反映されます。`,
    "この段は、ふつう年に1回、4〜6月の給与をもとに決まります。実際の1年には複数の段が混ざるため、年額は目安です。",
    `年収${edges.join("と")}を少し超えたところで、所得税の基礎控除が一段下がります。2026年分と2027年分の決まりです。`,
    "自営業の方、健康保険組合や共済組合の方、賞与のある方には、そのままは当てはまりません。年収が高く賞与もある場合、厚生年金の上限が月給と賞与で別々なため、年に10万円を超える差が出ることもあります。正しい額は給与明細でご確認ください。",
    "住民税と雇用保険の端数の扱いは、公的機関のページで確認できていません（差は年に200円ほどまで）。住民税の全体を計算した公的な例も見つからず、照らし合わせていません。",
  ]), WORDS[lang].kept];
}
export function tile(lang: Lang): Tile {
  const { tr, ja } = speech(lang), left = takeHome(whoOf(START)).left;
  return { id: "takehome", lead: tr("An example: ¥5,000,000 a year", "例：年収500万円なら"), figure: ja ? speech(lang).about(left) : `¥${(left / 1e6).toFixed(2)}m`, title: tr("What is left of my pay", "手取りはいくら"), text: tr(`What is left after insurance and tax: a Tokyo employee, no bonus, ${YEAR}.`, `保険料と税金を引いて残る額です（東京の会社員、賞与なし、${YEAR}年）。`) };
}

// ---- Pictures, for a space of W by H

export interface Picture { parts: Child; told: string }
const text = (x: number, y: number, said: string, more: Record<string, string | number> = {}) => h("text", { x, y, ...more }, said);
const rect = (x: number, y: number, width: number, height: number, fill: string, more: Record<string, string | number> = {}) => h("rect", { x, y, width: Math.max(0, width), height: Math.max(0, height), fill, ...more });
/** How wide a sum is in the headline font, in parts of its size: enough to keep it inside its box. */
const widthOf = (said: string) => [...said].reduce((sum, c) => sum + (c === "," ? 0.25 : /[円万]/.test(c) ? 1 : 0.54), 0);

/** The pay as a block, cut into slices. */
export function payPicture(r: Cut, pay: number, S: Entries, lang: Lang, W: number, H: number): Picture {
  const { tr, yen } = speech(lang), slim = W < 560, pad = slim ? 14 : 28, col = W * (slim ? 0.46 : 0.5), gap = 5, tall = H - pad * 2 - gap * 5, per = S.u === "m" ? 12 : 1;
  const parts: El[] = [], share = Math.round((r.left / pay) * 100), sum = (part: Part) => yen(round(r[part] / per, per === 12 ? 10 : 100)); let y = pad;
  const tags = PARTS.map((part, i) => { const [colour, en, ja] = LOOK[part], height = Math.max(3, (r[part] / pay) * tall), x = pad + (5 - i) * (slim ? 3 : 6), mid = y + height / 2; parts.push(rect(x, y, col, height, colour)); y += height + gap; return { part, colour, name: tr(en, ja), from: x + col, mid, at: 0 }; });
  const rest = H - pad - y, middle = y + rest / 2, big = yen(round(r.left / per, per === 12 ? 100 : 1000)), size = Math.min(slim ? 40 : 76, (col - 28) / widthOf(big));
  parts.push(rect(pad, y, col, rest, YOU), text(pad + 16, middle - (slim ? 20 : 34), tr("What is left", "手取り")), text(pad + 14, middle + (slim ? 18 : 32), big, { class: "big", "font-size": +size.toFixed(1) }),
    text(pad + 16, middle + (slim ? 42 : 62), tr(`${share}% of the pay`, `額面の${share}%`) + (per === 12 ? tr(", a month", "・月平均") : "")));
  const step = slim ? 46 : Math.min(62, (H - pad * 2) / 5.5), lx = pad + col + (slim ? 40 : 74);
  tags.forEach((tag, i) => { tag.at = Math.max(tag.mid, i ? tags[i - 1]!.at + step : pad + 14); });
  for (const { part, colour, name, from, mid, at } of tags) parts.push(h("path", { d: `M${from + 4} ${mid.toFixed(1)}L${(lx - 26).toFixed(1)} ${at.toFixed(1)}H${(lx - 10).toFixed(1)}`, stroke: colour, "stroke-width": 3, fill: "none" }), text(lx, at - 4, W < 340 && part === "employment" ? tr("Employment", name) : name), text(lx, at + (slim ? 17 : 22), sum(part), { class: "v" }));
  return { parts, told: `${tr("What is left", "手取り")} ${big}. ${tags.map(({ part, name }) => `${name} ${sum(part)}`).join(", ")}` };
}
/** A raise is a note, cut. A fall shows what comes in over what goes out, and the part that is missing. */
export function notePicture(S: Entries, lang: Lang, W: number, H: number): Picture {
  const { tr, about, cut } = speech(lang), n = nextTen(whoOf(S)), parts: El[] = [], paint = (part: Part) => (part === "employment" ? "#BDE5FF" : LOOK[part][0]);
  if (!n.kind) {
    const r = raise(whoOf(S), RAISE), room = W - 22, w = (r.left / RAISE) * room; let x = w + 8, k = 0;
    parts.push(rect(0, 8, w, H - 16, YOU, { rx: 6 })); if (w >= 210) parts.push(h("circle", { cx: w - 58, cy: H / 2, r: 27, fill: "none", stroke: INK, "stroke-width": 4 }), text(w - 58, H / 2 + 11, "¥", { class: "v", "text-anchor": "middle", fill: INK }));
    parts.push(text(18, H / 2 + 12, about(r.left), { class: "big", fill: INK, "font-size": W < 420 ? 30 : 36 }));
    for (const part of PARTS) if (r[part] > 0) { const wide = (r[part] / RAISE) * room; parts.push(rect(x, 8 + (k++ % 2 ? 5 : -5), Math.max(2, wide - 2), H - 16, paint(part))); x += wide + 2; }
    return { parts, told: about(r.left) };
  }
  const out = PARTS.filter((part) => n[part] > 0), back = PARTS.filter((part) => n[part] < 0), k = W / out.reduce((sum, part) => sum + n[part], 0), high = (H - 14) / 2, missing = `−${cut(n.left)}`; let x = TEN * k, at = 0;
  parts.push(rect(0, 0, x, high, YOU, { rx: 6 }), text(10, high / 2 + 7, tr("+¥10,000", "+1万円"), { class: "big", fill: INK, "font-size": W < 420 ? 14 : 20 }));
  for (const part of back) { parts.push(rect(x + 2, 0, -n[part] * k - 2, high, paint(part))); x -= n[part] * k; }
  parts.push(rect(x + 3, 2, W - x - 5, high - 4, "none", { rx: 6, stroke: "#fff", "stroke-width": 3, "stroke-dasharray": "7 6" }), text((x + W) / 2, high / 2 + 8, missing, { class: "big", fill: "#fff", "text-anchor": "middle", "font-size": W < 420 ? 20 : 25 }));
  for (const part of out) { parts.push(rect(at, high + 10, Math.max(2, n[part] * k - 2), high, paint(part))); at += n[part] * k; }
  return { parts, told: missing };
}
/** At every pay, what 10,000 yen more bring. `every`: everyTen() for this visitor, worked out once. */
export function curvePicture(S: Entries, every: Fall[], lang: Lang, W: number, H: number): Picture {
  const { tr, yen } = speech(lang), T = 12, B = H - 24, top = 12_000, low = -40_000, x = (pay: number) => +(((pay - MIN) / (MAX - MIN)) * W).toFixed(1), y = (v: number) => +(T + ((top - v) / (top - low)) * (B - T)).toFixed(1), zero = y(0), here = nextTen(whoOf(S)).left;
  const line = (x1: number, x2: number, y1: number, y2: number, more: Record<string, string | number>) => h("line", { x1, x2, y1, y2, ...more });
  return { told: tr("What ¥10,000 more brings, at every pay", "1万円増えたときの手取りの変化（年収別）"), parts: [line(0, W, zero, zero, { stroke: "#fff", "stroke-width": 2 }),
    [-20_000, -40_000].map((v) => [line(0, W, y(v), y(v), { stroke: "#fff", opacity: 0.22 }), text(W, y(v) - 4, `−${yen(-v)}`, { class: "s", "text-anchor": "end" })]),
    [5, 10, 15].map((m) => text(x(m * 1e6), H - 5, tr(`¥${m}m`, `${m * 100}万円`), { class: "s", "text-anchor": "middle" })),
    h("path", { d: every.filter(({ left }) => left >= 0).filter((_, i) => i % (W < 900 ? 3 : 1) === 0).map(({ pay, left }) => `M${x(pay)} ${zero}V${y(left)}`).join(""), stroke: YOU, "stroke-width": W < 900 ? 2 : 1.5 }),
    every.filter(({ left }) => left < 0).map(({ pay, left, kind }) => (kind === "basic" ? [line(x(pay), x(pay), zero, B, { stroke: "#FF8FA6", "stroke-width": 2, "stroke-dasharray": "2 3" }), line(x(pay), x(pay), zero, y(left), { stroke: "#FF8FA6", "stroke-width": 5 })] : line(x(pay), x(pay), zero, y(left), { stroke: "#B9A2FF", "stroke-width": W < 420 ? 2 : 3 }))),
    line(x(S.p), x(S.p), 2, B, { stroke: "#fff", "stroke-width": 2 }), h("circle", { cx: x(S.p), cy: y(here), r: 8, fill: YOU, stroke: INK, "stroke-width": 3 })] };
}
/** The falls before and after a pay, with what their buttons say. */
export function hops(S: Entries, every: Fall[], lang: Lang): { pay: number | null; label: string }[] {
  const { tr, man } = speech(lang), all = every.filter(({ left }) => left < 0), of = (fall: Fall | undefined, name: string) => ({ pay: fall?.pay ?? null, label: fall ? `${name}: ${man(fall.pay)}` : name });
  return [of(all.findLast(({ pay }) => pay < S.p), tr("Step before", "前の段")), of(all.find(({ pay }) => pay > S.p), tr("Next step", "次の段"))];
}
export const find = (every: Fall[], lang: Lang) => { const n = every.filter(({ left }) => left < 0).length; return speech(lang).tr(`At ${n} places, ¥10,000 more leaves you with less.`, `1万円増えると手取りが減る年収が、${n}か所あります。`); };

// ---- The page

const draw = (id: string, W: number, H: number, { parts, told }: Picture) => h("svg", { class: "t-draw", id, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": told }, parts);
export function takehomePage(lang: Lang, today: string): Child[] {
  const { tr, num, man, yen } = speech(lang), S = START, who = whoOf(S), every = everyTen(who), at = `v${Math.round(((S.p - MIN) / (MAX - MIN)) * 100)}`, label = tr("My pay for a year, before anything is taken off", "1年間の給与（額面・税込み）");
  const pick = (name: string, key: string, list: Parameters<typeof seg>[1]) => h("div", { class: "t-pick", role: "group", "aria-label": name }, h("span", {}, name), seg(key, list));
  return [top("takehome", lang, headlineOf(S, lang), h("p", { class: "t-whom" }, whom(lang, today))),
    h("div", { class: "t-band t-take" }, h("div", { class: "t-white" }, draw("t-pay", 760, 480, payPicture(takeHome(who), S.p, S, lang, 760, 480))),
      h("div", { class: "t-fill dark t-next" }, h("h2", {}, why(nextTen(who), lang)), draw("t-note", 560, 96, notePicture(S, lang, 560, 96)), h("p", { class: "t-find" }, find(every, lang)),
        h("div", { class: "t-curve" }, draw("t-curve", 560, 200, curvePicture(S, every, lang, 560, 200)), every.filter(({ left, kind }) => left < 0 && kind === "basic").map(({ pay }, i) => h("button", { type: "button", class: `edge${i ? " right" : ""} v${Math.round(((pay - MIN) / (MAX - MIN)) * 100)}`, "data-p": pay, "aria-pressed": "false", "aria-label": tr(`Go to a pay of ${yen(pay)}, where the basic deduction falls`, `基礎控除が下がる年収${man(pay)}を見る`) }, tr(`¥${pay / 1e6}m`, man(pay))))),
        h("div", { class: "hop" }, hops(S, every, lang).map(({ pay, label: name }) => h("button", { type: "button", disabled: pay === null ? "" : undefined }, name))))),
    h("div", { class: "t-dials t-picks" }, h("div", { class: "t-dial" }, h("label", { for: "exact" }, label), h("div", { class: "exact" }, tr("¥", ""), h("input", { id: "exact", type: "text", inputmode: "numeric", autocomplete: "off", maxlength: 14, value: num(S.p) }), tr("", "円"), h("small", { role: "status" })),
      h("input", { type: "range", name: "p", min: MIN, max: MAX, step: TEN, value: S.p, class: at, "aria-label": label, "aria-valuetext": man(S.p) })),
      pick(tr("Aged 40 to 64", "40〜64歳"), "a", [[0, tr("No", "いいえ"), true], [1, tr("Yes", "はい"), false]]), pick(tr("Dependant", "扶養家族"), "d", [[0, tr("None", "なし"), true], [1, tr("One", "1人"), false]]), pick(tr("Shown", "表示"), "u", [["y", tr("By year", "年"), true], ["m", tr("By month", "月"), false]])),
    h("div", { class: "t-foot t-end" }, h("button", { class: "t-reset", type: "button" }, WORDS[lang].reset), h("span", {}, tr(WORDS.en.advice, "試算です。税務などの助言ではありません。")), h("button", { class: "i", type: "button", "data-info": "", "aria-label": WORDS[lang].note }, "i")), h("noscript", {}, h("p", { class: "t-foot" }, WORDS[lang].script))];
}
export const startHeadline = (lang: Lang) => headlineOf(START, lang);
export const banknote = (): El => h("svg", { viewBox: "0 0 64 64", "aria-hidden": "true" }, parse(`<path d="M2 18h34v28H2z" fill="#FFC21A"/><circle cx="19" cy="32" r="8" fill="none" stroke="${INK}" stroke-width="3"/><path d="M38 14h5v28h-5z" fill="#6B3FD4"/><path d="M45 21h4v28h-4z" fill="#08805E"/><path d="M51 14h4v28h-4z" fill="#2349E8"/><path d="M57 21h5v28h-5z" fill="#fff"/>`));
