// A month's report: six pictures, drawn by code from the figures. No script is needed to see them.
import { pic } from "../lib/art.ts";
import type { Back, Book } from "../lib/book.ts";
import { h, type Child } from "../lib/nodes.ts";
import type { Index } from "../lib/site-data.ts";
import { pct, tenth } from "../lib/words.ts";

export const FIRST_REPORT = "2020-01";
const YEAR: Back = 12;
const wide = (percent: number): string => `${Number(percent.toFixed(2))}%`;

export function report(b: Book, index: Index, m: number): { title: string; said: string; content: Child } {
  const { t, ph, yen, when, name } = b, first = b.months.indexOf(FIRST_REPORT), base = `/${b.lang}/prices/`, before = m - 12;
  const { high, low, asideLow, asideHigh } = b.ends(m, YEAR), like = b.ranked(m, YEAR).filter((x) => x.same), up = like.filter((x) => x.by > 1), down = like.filter((x) => x.by < -1), level = like.filter((x) => Math.abs(x.by) <= 1);
  const by19 = b.ranked(m, "2019").filter((x) => x.same).reverse().slice(0, 5), rates = b.rate.slice(before, m + 1);
  const title = t(`${b.whenLong(m)} in six pictures`, `6つの図で見る|${b.whenLong(m)}の物価`), dearer = `${name(high.id)}${t(": ", "は|1年で")}${pct(high.by)}`;

  const two = (id: string): Child => {
    const [was, now] = [b.price(id, before)!, b.price(id, m)!], most = Math.max(was, now), bar = (n: number) => h("svg", { class: "fill", height: wide((n / most) * 54) });
    return h("div", { class: "two" }, h("div", {}, h("b", {}, yen(was)), bar(was), h("span", {}, when(before))), h("div", {}, pic(id), h("b", {}, yen(now)), bar(now), h("span", {}, when(m))));
  };
  const heap = (list: { id: string }[], word: string): Child => h("div", {}, h("span", { class: "heap" }, list.map(({ id }) => pic(id))), h("b", {}, list.length), h("span", {}, word));

  const lo = Math.min(...rates), hi = Math.max(...rates), y = (n: number) => 120 - ((n - lo) / (hi - lo || 1)) * 90, dollars = Math.round(rates[12]!) - Math.round(rates[0]!), size = yen(Math.abs(dollars));
  const groups = index.groups.map(({ id, name: words, by }) => ({ name: t(words.en.replace(" and household goods", ""), id === "clothes" ? "衣類・履物" : id === "other" ? "その他" : words.ja), by: by[m]! })).sort((p, q) => q.by - p.by);
  const below = Math.max(0, -Math.min(...groups.map((q) => q.by))), above = Math.max(0, ...groups.map((q) => q.by)), unit = 78 / (below + above || 1);
  const peak = b.fromPeak(low.id, m, YEAR), where = b.standing(low.id, m, YEAR), fell = low.by < -0.5, aside = (yes: boolean) => (yes ? t(", bills aside", "|（光熱費を除く）") : "");
  const lines = (en: string, ja: string): Child => t<Child>(en, ph(ja));

  const step = (to: number, side: string, sign: string, said: string): Child => h("a", { class: `alt ${side}`, href: to >= first && to <= b.last ? `/${b.lang}/reports/${b.months[to]}/` : undefined, "aria-label": said }, sign);
  const content = [
    h("div", { class: "rephead" }, step(m - 1, "prev", "‹", t("The month before", "前の月")), step(m + 1, "nxt", "›", t("The month after", "次の月")), h("h1", {}, lines(title, title)), h("button", { class: "i", "data-info": "", "aria-label": t("How a report is made", "レポートの作り方") }, "i")),
    index.mended.filter(({ month }) => month === b.months[m]).map(({ line }) => h("p", { class: "mended" }, line[b.lang])),
    h("section", { class: "six6" },
      h("a", { class: "red", href: `${base}?i=${high.id}&m=yen` }, h("h2", {}, lines(`${dearer} in a year, the biggest ${high.by > 0 ? "rise" : "change"}${aside(asideHigh)}`, `${dearer}、|いちばんの|値上がり${aside(asideHigh)}`)), two(high.id)),
      h("a", { class: "blue", href: `${base}?i=${low.id}&m=yen` }, h("h2", {}, peak
        ? lines(`${name(low.id)}: ${pct(low.by)} from ${b.its(low.id)} peak a year before, ${where}`, `${name(low.id)}は|1年前のピークから|${pct(low.by)}、|${where}`)
        : lines(`${name(low.id)}: ${pct(low.by)} in a year, ${fell ? "the biggest fall" : "the smallest rise"}${aside(asideLow)}${where && `, ${where}`}`, `${name(low.id)}は|1年で${pct(low.by)}、|${fell ? "いちばんの|値下がり" : "値上がりは|いちばん小さい"}${aside(asideLow)}${where && `、|${where}`}`)), two(low.id)),
      h("a", { class: "white", href: `${base}?i=${b.ids.join(",")}&m=yen` }, h("h2", {}, lines(`${up.length} of ${like.length} things rose by more than 1% in a year`, `${like.length}品のうち${up.length}品が、|1年で1%を超える|値上がり`)), h("div", { class: "heaps" }, heap(up, t("up", "値上がり")), heap(level, t("within 1%", "±1%以内")), heap(down, t("down", "値下がり")))),
      h("a", { class: "violet", href: `${base}?i=yen&m=yen` }, h("h2", {}, lines(`A dollar cost ${yen(rates[12]!)}, ${dollars ? `${size} ${dollars > 0 ? "more" : "less"} than a year before` : "as a year before"}`, `1ドルは${yen(rates[12]!)}、|1年前${dollars ? `より|${size}の${dollars > 0 ? "円安" : "円高"}` : "とほぼ同じ"}`)),
        h("svg", { class: "wave", viewBox: "0 0 330 150", "aria-hidden": "true" }, h("path", { d: rates.map((n, i) => `${i ? "L" : "M"}${(i / 12) * 300 + 10} ${y(n).toFixed(1)}`).join(""), fill: "none", stroke: "#fff", "stroke-width": 5, "stroke-linejoin": "round", "stroke-linecap": "round" }), h("circle", { cx: 310, cy: y(rates[12]!).toFixed(1), r: 9, fill: "#FFC21A" }), h("text", { x: 10, y: 144 }, `${when(before)}${t(", ", " ")}${yen(rates[0]!)}`))),
      h("a", { class: "green", href: `/${b.lang}/tools/inflation/` }, h("h2", {}, lines(`All prices in Japan: ${tenth(index.all[m]!)} in a year`, `日本の物価全体は|1年で${tenth(index.all[m]!)}`)),
        h("div", { class: "ten" }, groups.map((q) => h("div", {}, h("span", {}, q.name), h("svg", {}, h("rect", { x: wide((q.by < 0 ? below + q.by : below) * unit), y: "14%", width: wide(Math.max(0.6, Math.abs(q.by) * unit)), height: "72%", rx: 3 }), h("text", { x: wide((below + Math.max(0, q.by)) * unit), dx: 7, y: "50%", "dominant-baseline": "central" }, tenth(q.by))))))),
      h("a", { class: "dark", href: `${base}?i=${by19.slice(0, 4).map((x) => x.id).join(",")}&m=chg` }, h("h2", {}, lines("Furthest from their price in 2019", "2019年から|いちばん上がったもの")), h("div", { class: "far" }, by19.map((x) => h("div", {}, pic(x.id), h("svg", { class: "fill", width: wide(Math.max(1, (x.by / by19[0]!.by) * 62)) }), h("b", {}, pct(x.by))))))),
    h("nav", { class: "old", "aria-label": t("All reports", "すべてのレポート") }, b.months.map((_, i) => i).filter((i) => i >= first).reverse().map((i) => h("a", { href: `/${b.lang}/reports/${b.months[i]}/`, "aria-current": i === m ? "page" : undefined }, pic(b.ends(i, YEAR).high.id), h("span", {}, when(i))))),
  ];
  const plain = title.replaceAll("|", "");
  return { title: plain, said: t(`${name(high.id)} ${pct(high.by)}, ${name(low.id)} ${pct(low.by)}${where && ` (${where})`}, all prices in Japan ${tenth(index.all[m]!)} in a year.`, `1年で${name(high.id)}は${pct(high.by)}、${name(low.id)}は${pct(low.by)}${where && `（${where.replaceAll("|", "")}）`}、日本の物価全体は${tenth(index.all[m]!)}。`), content };
}
export function notes(b: Book): Child {
  const { t } = b, { next } = b.site;
  return [
    h("p", {}, t("Code draws these pictures from the month's figures: prices in Tokyo, tax included, and the average yen rate.", "東京都区部の税込み価格と、月平均の為替レートから、プログラムが描いています。"), next && b.until(next.date, t(` The next report, ${b.monthName(next.month)}, comes when Japan publishes its prices on ${b.day(next.date)}.`, `次の${b.monthName(next.month)}分は、統計が公表される${b.day(next.date)}に出ます。`), t(` The next report, ${b.monthName(next.month)}, is expected today, once Japan publishes its prices.`, `次の${b.monthName(next.month)}分は、統計の公表後、きょう出る予定です。`))),
    h("p", {}, t(`A thing whose survey item changed during the year is left out of the pictures of single things; the list since 2019 leaves out what changed since then, such as coffee. "All prices" is Japan's consumer price index and its ten groups.`, "この1年で調査品目が変わったものは、個別の品目の絵から除いています。2019年からの一覧では、それ以降に変わったもの（コーヒーなど）を除いています。「物価全体」は、全国の消費者物価指数とその10大費目です。"))];
}
