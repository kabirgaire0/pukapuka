// The words of the page About. {name} is a figure that the build puts in; none is typed here.
// What a sentence rests on: research/report/method-page-text.md for what the old method page said too,
// spikes/S-money/MONEY-DATA.md for the index and the spending survey. Facts nobody has read: unread.ts.
import type { Lang } from "../lib/words.ts";
import { TOOLS } from "../tools/list.ts";
import { YEAR } from "../tools/takehome-rules.ts";

/** The tool is on, and so are its words here. */
export const TAKEHOME = TOOLS.includes("takehome");

export interface Section { id: string; heading: string; paragraphs: string[] }
/** things, first, last, year: the number of things, the first and the newest month, the year of the spending survey. */
export type FactName = "things" | "first" | "last" | "year";

export const ABOUT: Record<Lang, { title: string; description: string; three: [string, string, string]; sources: string; names: { newest: string; series: string }; built: string; sections: Section[] }> = {
  en: {
    title: "About", description: "Where the figures come from, how they are worked out, and what stays on your own device.",
    three: ["Official prices, new every month", "Drawn by code from the figures", "Your own numbers stay with you"],
    sources: "Sources", names: { newest: "Newest month", series: "Series" }, built: "How this was built",
    sections: [
      { id: "prices", heading: "The prices", paragraphs: [
        "{things} everyday things, from eggs to electricity, month by month from {first} to {last}. The prices are those of Tokyo, tax included, from the national retail price survey, which has prices by city and none for the whole country.",
        "We work out the amounts shown, such as a dozen eggs, which Japan sells in tens. Electricity and gas are the bill for a fixed use. In some months the government paid a part of electricity and gas bills; when such a discount ends, the price jumps. Since 2022 Japan has subsidised petrol for long periods, which kept its price down.",
        "“Since 2019” compares with the average of that year. “Item changed” means that the survey now prices another product, pack or amount; our figures then count from that month.",
        "These are averages, not your shop: yours may be cheaper or dearer.",
      ] },
      { id: "us", heading: "The American line", paragraphs: [
        "You can add US prices to a chart, as context. They are averages over many cities. US food prices are published before sales tax. Petrol prices include the taxes on fuel in both countries.",
        "The things are alike, not the same: brands, sizes and kinds differ. The note on each thing says how, and where the match is poor, the chart says so too.",
        "In yen, a US price is turned at the average exchange rate of its month, so the line also moves when the yen does. In “Change” it stays in dollars.",
      ] },
      { id: "index", heading: "All prices, and your own", paragraphs: [
        "“All prices” is Japan’s consumer price index: the whole country, everything households buy. The prices of our {things} things can move differently.",
        "“My inflation” takes the ten groups of that index and weights them by your spending instead of the average household’s. It starts from the average spending of people living alone in {year}, and leaves out the rent that owners would pay to themselves.",
        "“My savings”, “Saving monthly” and “My loan” work with assumptions that you set. They are calculations, not forecasts and not advice.",
        ...(TAKEHOME ? [`“My pay” is an approximation by the rules of ${YEAR}, for an employee in Tokyo without a bonus. Its rates come from the offices named under “Sources”, not from statistics.`] : []),
      ] },
      { id: "checks", heading: "How the figures are checked", paragraphs: [
        "Before an update, the program checks every figure: no month lost that we already had, no impossible value, no jump far beyond what that thing has ever done. If a check fails, the site keeps the figures it had, and a person has to look.",
        "A line breaks where an office published no figure. We do not fill the gap.",
        "When an office corrects a figure, a later update takes the correction over, with one limit. When a new month of Tokyo’s prices comes out, this site reads the last twelve months again. If the office corrects an older price, the site does not notice by itself; a person looks once a year.",
        "We also compared a random sample of the figures with a second table of the same statistics, where there is one. That finds our reading mistakes, not mistakes in the survey.",
      ] },
      { id: "device", heading: "What stays on your device", paragraphs: [
        "Your language, your basket and what you set in the tools are kept in this browser. No account, no cookies, no visitor tracking.",
        "What you set in a tool also stands in the page’s address, after the sign #. Browsers do not send that part to anybody, but your browser’s history shows it, and a link you copy carries it.",
        "As with every website, the computer that delivers these pages receives your browser’s requests, with the page and the view you chose.",
      ] },
    ],
  },
  ja: {
    title: "このサイトについて", description: "数字の出どころ、計算のしかた、そしてお使いの端末に残るもの。",
    three: ["公的な統計を、|毎月更新", "絵もグラフも、|数字から|プログラムで", "あなたの数字は、|あなたの手元に"],
    sources: "出典", names: { newest: "最新の月", series: "系列の数" }, built: "このサイトのつくり方",
    sections: [
      { id: "prices", heading: "値段について", paragraphs: [
        "卵から電気代まで、身近な{things}品目の値段を、{first}から{last}まで月ごとに載せています。値段は東京都区部の税込み価格で、出典は国の小売物価統計調査です。この調査には都市ごとの値段があり、全国の値段はありません。",
        "表示している量に合わせた計算は当サイトによるものです。電気代とガス代は、決まった使用量の料金です。電気とガスには、政府の値引きがあった時期があります。値引きが終わると、値段は大きく上がります。日本では2022年以降、長い期間にわたりガソリンに補助金が出ており、値段が抑えられています。",
        "「2019年から」は、2019年の平均と比べた変化です。「品目変更」は、調査の対象が別の商品や内容量に変わったという意味で、変化率はその月から数え直しています。",
        "平均の値段なので、お近くのお店とは違うことがあります。",
      ] },
      { id: "us", heading: "アメリカの線", paragraphs: [
        "グラフには、参考としてアメリカの値段を重ねられます。多くの都市の平均です。アメリカの食品の値段は、売上税を含まない金額で公表されています。ガソリンは、どちらの国の値段にも燃料への税が含まれています。",
        "比べている品目は似ていますが、同じではありません。銘柄、大きさ、種類が違います。違いは品目ごとの説明に書き、種類が大きく違うものはグラフにもそう書いています。",
        "円の表示では、アメリカの値段をその月の平均為替レートで円にしています。そのため、円相場が動くだけでも線が動きます。「変化率」ではドルのまま比べます。",
      ] },
      { id: "index", heading: "物価全体と、わたしの物価", paragraphs: [
        "「物価全体」は、全国の消費者物価指数です。家計が買うものすべてが対象なので、ここにある{things}品目の値段とは違う動きをすることがあります。",
        "「わたしの物価」は、この指数の10の費目を、平均的な家計ではなく、あなたの支出の割合で平均したものです。はじめの金額は{year}年の一人暮らしの平均です。持ち家の人が自分に払うとみなす家賃は含みません。",
        "「貯金」「積立」「住宅ローン」の試算は、ご自分で決めた条件での計算です。予測でも、投資などの助言でもありません。",
        ...(TAKEHOME ? [`「手取り」は、東京で働く賞与のない会社員について、${YEAR}年の決まりで計算した目安です。料率や税率は、「出典」に挙げた機関のページによるもので、統計ではありません。`] : []),
      ] },
      { id: "checks", heading: "数字の確認", paragraphs: [
        "プログラムは、更新の前にすべての数字を確かめます。すでにある月が消えていないか、ありえない値がないか、その品目の過去の動きを大きく超える変化がないかを見ます。一つでも引っかかれば何も更新せず、それまでの数字を残し、人が確かめます。",
        "統計に数字がない月は、線が切れます。推計で埋めることはしません。",
        "公的機関が数字を訂正したときは、その後の更新で反映します。ただし東京の価格は、新しい月が公表されるたびに直近12か月分を読み直します。それより前の価格が訂正されても自動では反映されず、年に一度、人が確認します。",
        "無作為に選んだ数字を、同じ統計の別の表があるものは、それとも照らし合わせました。これでわかるのは当サイトの読み取りの誤りで、調査そのものの誤りではありません。",
      ] },
      { id: "device", heading: "お使いの端末に残るもの", paragraphs: [
        "選んだ言語、買い物かご、試算で決めた数字は、このブラウザの中に保存されます。会員登録も、クッキーも、訪問者の追跡もありません。",
        "試算の数字は、ページのアドレスの「#」の後ろにも入ります。ブラウザがこの部分をどこかに送ることはありませんが、閲覧履歴や、コピーしたリンクからは見えます。",
        "どのウェブサイトでも同じですが、ページを配信するコンピューターには、開いたページと選んだ表示がブラウザから届きます。",
      ] },
    ],
  },
};

/** The bank's own sentence for its credit in Japanese, word for word from its notice, read on 2027-01-02:
    https://www.stat-search.boj.or.jp/info/api_notice.pdf. The registry holds the English one. */
export const BOJ_JA = "このサービスは、日本銀行時系列統計データ検索サイトのAPI機能を使用しています。サービスの内容は日本銀行によって保証されたものではありません。";
/** The offices as a Japanese reader knows them; a source that is not here keeps the name in the registry. */
export const SOURCES_JA: Record<string, string> = {
  "Statistics Bureau of Japan, Retail Price Survey": "総務省統計局「小売物価統計調査」",
  "Statistics Bureau of Japan, Consumer Price Index": "総務省統計局「消費者物価指数」",
  "U.S. Bureau of Labor Statistics, Average Price Data": "アメリカ労働統計局（平均価格）",
  "Bank of Japan, Time-Series Data Search": "日本銀行「時系列統計データ検索サイト」",
};
export const fillIn = (text: string, facts: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (_, name: string) => { if (!facts[name]) throw new Error(`about: there is no figure {${name}}`); return facts[name]; });
