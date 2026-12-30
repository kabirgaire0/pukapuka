// This month: the board, and the parts of it that a script writes anew.
import { INK, pic, trolley } from "../lib/art.ts";
import { BILLS, START, type Back, type Book } from "../lib/book.ts";
import { NAME } from "../lib/name.ts";
import { h, parse, type Child, type El } from "../lib/nodes.ts";
import { pct } from "../lib/words.ts";

const BACKS: Back[] = [1, 12, "2019"];
const COLOURS = ["#E0214F", "#FFC21A", "#6B3FD4", "#08805E"];
const WAVE = parse(`<path d="M0 20V8q25-12 50 0t50 0${" 50 0".repeat(22)}V20z"/>`);

export function headline(b: Book, back: Back): Child {
  const { t, name, is, its } = b, { low, high, asideLow, asideHigh } = b.ends(b.last, back), peak = b.fromPeak(low.id, b.last, back), where = b.standing(low.id, b.last, back), up = Math.round(high.by), down = Math.round(-low.by), aside = asideHigh || asideLow;
  if (b.lang === "ja") return b.ph(`${aside ? "光熱費を除くと、|" : ""}${name(high.id)}は|${back === "2019" ? "2019年から" : back === 1 ? "1か月で" : "1年で"}|${high.by >= 0.5 ? `${up}%値上がり` : `ほぼ横ばい（${pct(high.by)}）`}。|${name(low.id)}は|${low.by >= -0.5 ? `ほぼ横ばい（${pct(low.by)}）` : `${peak ? "ピークから|" : ""}${down}%値下がり${where && `、|${where}`}`}。`);
  const span = t(back === "2019" ? "since 2019" : back === 1 ? "in a month" : "in a year", ""), first = high.by >= 0.5 ? `${name(high.id)} ${is(high.id)} up ${up}% ${span}. ` : `${name(high.id)} rose most ${span}: ${pct(high.by)}. `;
  return `${aside ? `Bills aside, ${first[0]!.toLowerCase()}${first.slice(1)}` : first}${low.by < -0.5 ? `${name(low.id)} ${is(low.id)} down ${down}%${peak ? ` from ${its(low.id)} peak` : ""}${where && `, ${where}`}.` : `${name(low.id)} moved least: ${pct(low.by)}.`}`;
}
/** The reason, where the month's leader is a bill. */
export function why(b: Book, back: Back): string {
  const { low, high } = b.ends(b.last, back), turn = back === 1 && (BILLS.includes(high.id) || BILLS.includes(low.id)) ? b.supportTurn(b.last) : "", used = b.last > 1 ? b.whenOnly(b.last - 2) : "";
  return turn === "ended" ? b.t(`The government's discount on electricity and gas, for use up to ${used}, had ended. That is part of the rise.`, `政府による電気・ガス料金の値引き（${used}使用分まで）が終わったことも一因です。`)
    : turn === "began" ? b.t("A government discount on electricity and gas had begun. That is part of the fall.", "政府による電気・ガス料金の値引きが始まったことも一因です。") : "";
}
export function waterline(b: Book, back: Back, small: boolean): string {
  const { t } = b, gone = b.ids.length - b.ranked(b.last, back).filter((x) => x.same).length;
  const level = back === "2019" ? t("The average of 2019", "2019年の平均") : t(`The price ${back === 1 ? "a month" : "a year"} ago`, `${back === 1 ? "1か月前" : "1年前"}の値段`);
  return (small ? t(`Waterline: t${level.slice(1)}`, `水面＝${level}`) : level) + (gone ? t(`. ${gone} changed ${gone === 1 ? "item" : "items"} left out`, `（品目変更の${gone}品を除く）`) : "");
}
/** A thing whose survey item changed has no figure: only pages without script show it at all. */
export const label = (b: Book, id: string, by: number, back: Back): string => !b.same(id, b.last, back) ? `${b.name(id)}${b.t(", item changed", "（品目変更）")}` : `${b.name(id)} ${pct(by)}${b.fromPeak(id, b.last, back) ? b.t(" from the peak", "（ピーク比）") : ""}`;
export const spoken = (b: Book, id: string, by: number, back: Back): string => `${b.name(id)}, ${b.amount(id)}: ${b.same(id, b.last, back) ? pct(by) : b.t("item changed", "品目変更")}${b.t(", now ", "、いま")}${b.yen(b.price(id, b.last)!)}`;

/** The dollar's line, with the coin at its end or, while it rolls, at another place. */
export function hill(b: Book, w: number, high: number): { drawing: El; coin(at: number): string } {
  const { rate, last } = b, lo = Math.min(...rate) - 14, hi = Math.max(...rate), x = (i: number) => (i / last) * (w - 44), y = (v: number) => high - ((v - lo) / (hi - lo)) * (high - 46);
  const coin = (at: number): string => { const a = Math.floor(at), v = rate[a]! + (rate[Math.min(last, a + 1)]! - rate[a]!) * (at - a); return `translate(${x(at).toFixed(1)} ${(y(v) - 22).toFixed(1)}) rotate(${((at - last) * 14).toFixed(1)})`; };
  const drawing = h("svg", { width: w, height: high, viewBox: `0 0 ${w} ${high}`, "aria-hidden": "true" },
    h("path", { d: rate.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(""), fill: "none", stroke: "#fff", "stroke-width": 4, "stroke-linejoin": "round" }),
    h("text", { x: 0, y: high - 8 }, b.t("2019", "2019年")), h("g", { class: "roll", transform: coin(last) }, pic("dollar", { x: -20, y: -20, width: 40, height: 40 })));
  return { drawing, coin };
}

/** What the basket costs, and against a year ago without the things that changed since. */
export function basketWords(b: Book, basket: string[]): { sum: string; eggs: string; said: string } {
  const { t, yen, last, lang } = b, kept = basket.filter((id) => b.same(id, last, 12) && b.price(id, last) !== null && b.price(id, last - 12) !== null), gone = basket.filter((id) => !kept.includes(id));
  const by = Math.round(b.total(kept, last) - b.total(kept, last - 12)), size = yen(Math.abs(by));
  const but = !gone.length ? "" : gone.length === 1 ? t(`, ${b.name(gone[0]!).toLowerCase()} not counted`, `（品目変更の${b.name(gone[0]!)}を除く）`) : t(`, ${gone.length} changed things not counted`, `（品目変更の${gone.length}品を除く）`);
  const parts = kept.map((id) => ({ id, d: Math.round(b.price(id, last)! - b.price(id, last - 12)!) })).sort((p, q) => Math.abs(q.d) - Math.abs(p.d)), [lead, ...others] = parts;
  const alone = lead && others.length && Math.abs(lead.d) > others.reduce((s, x) => s + Math.abs(x.d), 0) ? t(` ${b.name(lead.id)} alone ${b.is(lead.id)} ${yen(Math.abs(lead.d))} ${lead.d > 0 ? "more" : "less"}.`, `${b.name(lead.id)}だけで${yen(Math.abs(lead.d))}${lead.d > 0 ? "高く" : "安く"}なりました。`) : "";
  const said = !basket.length ? t("Tap what you buy.", "買うものをタップ。")
    : !kept.length ? t("The survey changed this item within the year, so there is nothing to compare.", "この1年で調査品目が変わったため、比べられません。")
    : lang === "ja" ? `1年前${by === 0 ? "と同じ" : `より${size}${by > 0 ? "高い" : "安い"}`}${but}。${alone}`
    : by === 0 ? `The same as a year ago${but}.` : `${size} ${by > 0 ? "more" : "less"} than a year ago${but}.${alone}`;
  return { sum: yen(b.total(basket, last)), eggs: basket.includes("eggs") ? t("eggs by the dozen", "卵は10個") : "", said };
}
/** Prices have moved on since the visitor was here. */
export function sinceLast(b: Book, basket: string[], seen: string): string {
  const m = b.months.indexOf(seen); if (m < 0 || m >= b.last) return "";
  const kept = basket.filter((id) => b.sameBetween(id, seen, b.last) && b.price(id, m) !== null && b.price(id, b.last) !== null), d = Math.round(b.total(kept, b.last) - b.total(kept, m)), size = b.yen(Math.abs(d));
  return b.t(`New since your last visit: the prices of ${b.whenLong(b.last)}. Your basket costs ${d ? `${size} ${d > 0 ? "more" : "less"}` : "the same"}.`, `前回のあと、${b.whenLong(b.last)}の値段が入りました。かごの中身は${d ? `${size}${d > 0 ? "高く" : "安く"}なっています` : "同じ値段です"}。`);
}
/** What a million yen of today's things costs in ten years. */
export const later = (b: Book, percent: number): string => b.t(b.yen, b.yenBig)(Math.round(1e3 * (1 + percent / 100) ** 10) * 1000);

export function home(b: Book): Child {
  const { t, ph, last, rate, yen } = b, { next } = b.site, back: Back = 12, { low, high } = b.ends(last, back), basket = basketWords(b, START), mark = b.site.tenYears.toFixed(1), day = next && b.day(next.date, true);
  const lead = h("a", { class: "tile violet coin", href: `/${b.lang}/prices/?i=yen&m=yen` }, h("h2", {}, t(`A dollar costs ${yen(rate[last]!)}`, `1ドル＝${yen(rate[last]!)}`)), h("div", { class: "hill" }, hill(b, 372, 190).drawing),
    h("p", {}, t(`It was ${yen(rate[last - 12]!)} a year ago and ${yen(b.mean("yen", "2019")!)} in 2019.`, `1年前は${yen(rate[last - 12]!)}、2019年は${yen(b.mean("yen", "2019")!)}でした。`)));
  return h("div", { class: "board" },
    h("section", { class: "air" },
      h("div", { class: "airtop" },
        h("div", {}, h("p", { class: "agenda" }, h("b", {}, NAME[b.lang]), " ", h("span", {}, t("See what is happening to your money, and work out your own numbers.", "お金まわりの「いま」を見て、自分の数字で計算しよう。"))), h("h1", {}, headline(b, back)), h("p", { class: "why" }, why(b, back))),
        h("div", { class: "span" }, h("div", { class: "seg" }, BACKS.map((k) => h("button", { "data-b": k, "aria-pressed": String(k === back) }, k === 1 ? t("In a month", "1か月前比") : k === 12 ? t("In a year", "1年前比") : t("Since 2019", "2019年比")))),
          h("p", {}, t("Tokyo, ", "東京・"), b.whenLong(last), next && b.until(next.date, t(`. New prices on ${day}`, `　次の更新は${day}`), t(". New prices today", "　きょう更新予定"))))),
      h("div", { class: "sky" }, h("div", { class: "sea" }, h("svg", { viewBox: "0 0 1200 20", preserveAspectRatio: "none", "aria-hidden": "true" }, WAVE), h("span", {}, waterline(b, back, false))), h("div", { class: "lines" }),
        b.ids.map((id, i) => { const by = b.change(id, last, back) ?? 0;
          return h("a", { class: "up", "data-id": id, "data-n": i, href: `/${b.lang}/prices/?i=${id}&m=chg`, "aria-label": spoken(b, id, by, back) },
            h("i", { class: "balloon" }, h("svg", { viewBox: "0 0 40 74", "aria-hidden": "true" }, h("path", { d: "M20 2c12 0 18 9 18 19S28 43 20 46C12 43 2 31 2 21S8 2 20 2z", fill: COLOURS[i % 4] }), h("path", { d: "M20 46v28", stroke: INK, "stroke-width": 2 }))), pic(id), h("b", {}, label(b, id, by, back))); }))),
    lead,
    h("section", { class: "tile yellow bask" },
      h("div", { class: "sum" }, h("div", { class: "load" }, trolley(), h("div", {}, START.map((id) => pic(id, { "data-id": id })))), h("div", {}, h("h2", {}, t("My basket", "わたしの買い物かご")), h("strong", {}, basket.sum), h("small", {}, basket.eggs), h("p", {}, basket.said))),
      h("div", { class: "picks" }, b.ids.map((id) => h("button", { "data-id": id, "aria-label": `${b.name(id)}, ${b.amount(id)}`, title: `${b.name(id)} ${b.amount(id)}`, "aria-pressed": String(START.includes(id)) }, pic(id))))),
    h("a", { class: "tile red rep", href: `/${b.lang}/reports/` }, h("div", {}, h("h2", {}, t<Child>(`${b.whenOnly(last)} in six pictures`, ph(`6つの図で見る|${b.whenOnly(last)}の物価`))), next && h("p", {}, b.until(next.date, t(`The next report comes on ${day}.`, `次のレポートは${day}`), t("The next report comes today.", "次のレポートはきょうの予定")))), h("span", { class: "six" }, [high.id, low.id, "yen"].map((id) => pic(id)))),
    h("section", { class: "tile green later" },
      h("div", {}, h("h2", {}, t<Child>(["What costs ¥1,000,000 today would cost ", h("strong", {}, later(b, 2)), " in ten years"], [ph("いま100万円のものは、|10年後には"), h("span", { class: "ph" }, h("strong", {}, later(b, 2)), "に")]))),
      h("label", {}, t("if prices rise ", "物価が年"), h("output", {}, "2.0%"), t(" a year", "上がると"), h("input", { type: "range", min: 0, max: 6, step: 0.1, value: 2, "aria-label": t("Rise of prices in per cent a year", "物価上昇率（年、%）") }), h("u", { "data-mark": mark }, t(`${mark}% in the last ten years`, `過去10年は年${mark}%`))),
      h("a", { class: "alt", href: `/${b.lang}/tools/` }, t("Work out mine", "自分の数字で計算"))));
}
