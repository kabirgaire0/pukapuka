// Facts whose first source refuses our reader. One list for the whole site: a sentence on such a fact goes through
// said() or told(), and says here who has read what. scripts/check-release.ts lets nothing out while an entry is "unread".
//   "unread"             nobody has read a page that says it
//   "read"               a person has read the page and the sentence is right
//   "read by a session"  no person has: an AI session read it on official pages that let programs in. `reading` says
//                        which session and when, `pages` are the pages it read
//   "left out"           the sentence goes, wherever the site says it
import type { Lang } from "./words.ts";

export interface Unread {
  id: "us-food-tax" | "us-fuel-tax" | "petrol-subsidy" | "energy-discount";
  fact: string;
  /** The pages that were read; for "unread" and "left out", the page that somebody would have to read. */
  pages: string[];
  state: "unread" | "read" | "read by a session" | "left out";
  /** Who read the pages, and on which day. The words found there: research/factcheck/reading-list-check.md. */
  reading?: { by: string; on: string };
  /** Fixed wordings, word for word, and what stands there without the fact. A sentence with a figure in it asks told(). */
  wordings: Record<Lang, [from: string, to: string][]>;
}
const WORKER1 = { by: "worker1, an AI session", on: "2026-12-31" };

export const UNREAD: Unread[] = [
  {
    // Three private sites say so, no official page that we may open. views/prices.ts says "not confirmed" as well.
    id: "us-food-tax", fact: "US food prices are before sales tax.", state: "left out",
    pages: ["https://www.bls.gov/cpi/factsheets/average-prices.htm"],
    wordings: {
      en: [["US food prices are published before sales tax.", "Whether US food prices include sales tax is not confirmed here."]],
      ja: [["アメリカの食品の値段は、売上税を含まない金額で公表されています。", "アメリカの食品の値段に売上税が含まれるかどうかは、このサイトでは確認できていません。"]],
    },
  },
  {
    id: "us-fuel-tax", fact: "US petrol prices hold the taxes on fuel.", state: "read by a session", reading: WORKER1,
    pages: ["https://www.eia.gov/energyexplained/gasoline/factors-affecting-gasoline-prices.php", "https://catalog.data.gov/dataset/consumer-price-index-cpi"],
    wordings: {
      en: [[" Petrol prices include the taxes on fuel in both countries.", ""], [" Taxes on fuel are in both prices, and they differ.", ""]],
      ja: [["ガソリンは、どちらの国の値段にも燃料への税が含まれています。", ""], ["どちらの価格にも燃料への税が含まれ、税額は国によって異なります。", ""]],
    },
  },
  {
    id: "petrol-subsidy", fact: "Since 2022 Japan has subsidised petrol for long periods.", state: "read by a session", reading: WORKER1,
    pages: [
      "https://report.jbaudit.go.jp/org/r04/2022-r04-0633-0.htm", "https://www5.cao.go.jp/j-j/cr/cr24-4/chr24-4_03-01.html",
      "https://www.kantei.go.jp/jp/105/statement/2026/1029kaiken.html",
    ],
    wordings: {
      en: [[" Since 2022 Japan has subsidised petrol for long periods, which kept its price down.", ""], ["Since 2022 Japan has subsidised petrol for long periods, which kept this price down. ", ""]],
      ja: [["日本では2022年以降、長い期間にわたりガソリンに補助金が出ており、値段が抑えられています。", ""], ["日本では2022年以降、長い期間にわたり補助金が価格を抑えています。", ""]],
    },
  },
  {
    // The months come from data/. All seven periods were found on these pages; the ministry's own were not opened.
    id: "energy-discount", fact: "The government paid a discount on electricity and gas in certain months, for one up to September 2026.", state: "read by a session", reading: WORKER1,
    pages: [
      "https://www5.cao.go.jp/j-j/cr/cr24-4/chr24-4_03-01.html", "https://www5.cao.go.jp/keizai1/keizaitaisaku/followup/followup12/pdf/omonasesaku01.pdf",
      "https://www5.cao.go.jp/keizai-shimon/kaigi/minutes/2025/1001_shiryo01.pdf", "https://www5.cao.go.jp/keizai-shimon/kaigi/minutes/2025/1205_shiryo01.pdf",
      "https://www.cao.go.jp/minister/2602_m_kiuchi/20260804kaiken.html", "https://www.kantei.go.jp/jp/105/statement/2026/1029kaiken.html",
    ],
    wordings: {
      en: [[" In some months the government paid a part of electricity and gas bills; when such a discount ends, the price jumps.", ""], ["A government discount on electricity and gas lowered this price in these months.", ""]],
      ja: [["電気とガスには、政府の値引きがあった時期があります。値引きが終わると、値段は大きく上がります。", ""], ["この期間は、政府による電気・ガス料金の値引きが価格を下げています。", ""]],
    },
  },
];

/** The text without the facts that are left out. */
export const said = (text: string, lang: Lang, facts: Unread[] = UNREAD): string =>
  facts.filter(({ state }) => state === "left out").flatMap(({ wordings }) => wordings[lang]).reduce((now, [from, to]) => now.replaceAll(from, to), text);
/** Whether a sentence that rests on this fact may stand. */
export const told = (id: Unread["id"], facts: Unread[] = UNREAD): boolean => facts.some((fact) => fact.id === id && fact.state !== "left out");
