// The words of "How this was built". {name} is a figure the build puts in; the others tell of something that happened:
// the mistakes in research/factcheck/money-site-review.md (F5, G3) and coordination/plans/2026-12-30-money-site.md,
// the path and the decisions in research/report/how-built-text.md.
import type { Lang } from "../lib/words.ts";
import { TOOLS } from "../tools/list.ts";
import { AUTHOR, isReady } from "./author.ts";

export interface Block {
  lead?: string;
  text: string;
  /** A large figure above the text. */
  figure?: string;
  /** What a decision costs. */
  cost?: string;
  href?: string;
  /** What has to happen first: the author decides and writes it, or the site is public. `show` is its switch. */
  waits?: "author" | "launch";
  show?: boolean;
}
/** Two lines under the title: what the site is, and what it is made with. GitHub Actions is written and has never run there:
 *  "prepared", no more, until it has. Tests: 1,044 on 2026-12-30 (unit, site, dist, browser), said as a round figure. */
export const LEAD: Record<Lang, [string, string]> = {
  en: [
    `A site about everyday prices in Japan, from official statistics, with ${["no", "one", "two", "three", "four", "five", "six"][TOOLS.length]} tools for working out your own numbers.`,
    "Built with TypeScript and Astro as static pages, with no server and no framework in the browser. More than 1,000 automatic tests. A scheduled update through GitHub Actions is prepared.",
  ],
  ja: [
    `公的な統計をもとに、日本の身近な値段を見せるサイトです。自分の数字で試せる試算が${"〇一二三四五六"[TOOLS.length]}つあります。`,
    "TypeScriptとAstroでつくった静的サイトです。サーバーはなく、ブラウザ側のフレームワークも使っていません。自動テストは1,000件以上。GitHub Actionsによる定期更新は準備済みです。",
  ],
};
export interface Part { id: "author" | "numbers" | "mistakes" | "path" | "decisions" | "who"; heading: string; intro?: string; blocks: Block[] }

/** Measured on the built home page in Japanese, in KB of 1,000 bytes, compressed, fonts and scripts included, and
 *  rounded: 206 to 207 KB in 11 to 12 requests on 2026-12-30. tests/browser/ stops when a build is off by more than a fifth. */
export const SIZES = { weight: 200, requests: 12 };

/** The author's own part, by the draft in coordination/author-part-draft.md. {name}, {contact} and {job} come from author.ts. */
const ABOUT_AUTHOR: Record<Lang, { line: string; who: string[] }> = {
  en: { line: "By {name}", who: [
    "I am {name}. I set the goal: a site of interactive finance graphs that costs about 500 yen a month to run, with the planning done first. I set up six AI sessions, one to hand out the work and five to do it. They wrote the code and most of the words, and checked each other’s work under written rules.",
    "A finished version had passed its checks. I sent it back: I had asked for a site, and it read like a blog post. In a later draft, Tokyo and the US raced to fill a basket. I asked what that was for, because it seemed to look down on Japan, and it went. I also asked for the switch between Japanese and English.",
    "For {job}: {contact}.",
  ] },
  ja: { line: "作者：{name}", who: [
    "{name}です。目標は私が決めました。金融や物価のグラフを、触って試せるサイトにすること。運営費は月500円ほどまで。そして、まず計画に時間をかけることです。AIのセッションを六つ用意し、一つが仕事を割り振り、五つが作業をしました。プログラムと文章の大部分はAIが書き、書面の決まりに沿って互いの仕事を確かめています。",
    "確認をすべて通った版を、一度差し戻しました。頼んだのはサイトなのに、ブログ記事のようだったからです。その後の試作では、東京とアメリカが買い物かごを満たす速さを競っていました。日本を見下しているように見えたので、何のためかと尋ね、競争はなくなりました。日本語と英語の切り替えも、私が頼みました。",
    "{job}のお話があれば、{contact}までご連絡ください。",
  ] },
};
/** An empty text is still to be written, and not by a session where the author is meant. With `on`, the author's parts
 *  stand, and the stories say who asked and who reviewed: until then they only say that somebody did. */
export const howBuilt = (on: boolean): Record<Lang, Part[]> => {
  const mine = (texts: string[]): Block[] => texts.map((text) => ({ text, waits: "author", show: on }));
  return {
  en: [
    { id: "author", heading: "", blocks: [...mine([ABOUT_AUTHOR.en.line]), { text: "", waits: "launch", show: false }] }, // who, and how to reach them; links to the code and the run history
    { id: "mistakes", heading: "What the site was saying without meaning to", intro: "The sums were right each time. What was wrong was what a reader would take away.", blocks: [
      { lead: "First: a contest between countries", text: `An early version worked out how many minutes of average pay an everyday thing costs in Japan and in the US. One draft made a race of it: two people start work at nine, and one basket fills faster. Each figure was checked. Then ${on ? "the author looked" : "somebody looked"} at it and asked what it was for, because it seemed to look down on Japan. Nobody had decided to say that. The choice of what to measure had said it. Pay and the race went, and Japan’s prices now stand on their own.` },
      { lead: "Then: “invest”", text: `The next version had tools. One showed ¥100 in the bank as ¥73 after twenty years, in today’s money. Beside it, monthly saving grew 1.48 times, in the money of a later year. In today’s money it was 1.14 times. And the lowest return one saw was above zero. Side by side the two said: your money melts, so invest. ${on ? "A separate AI session, which looked at the finished pages cold, found this." : "A review that looked at the finished pages cold, apart from the building, found this."} Now both count in today’s money, the range starts with a loss, and the page says that one can end below what one paid in.` },
      { lead: "A fall that began at a peak", text: "“Rice is down 36% in a year” was right, and measured from the dearest month since 2019. Rice still cost 53% more than in 2019. When a comparison starts at a peak, the site now says so, by rule." },
      { lead: "A word that meant something else", text: `In the Japanese loan tool a line for “if the rate stays the same” was called 据え置き. For a loan, that word means a time in which only interest is paid. The code cannot know that; ${on ? "a later review by an AI session caught it" : "a later review caught it"}.` },
    ] },
    { id: "path", heading: "The path of one figure", intro: "In {month}, ten eggs cost ¥{eggs} in Tokyo, {change} against the average of 2019. Here is how that figure got here.", blocks: [
      { lead: "Fetch", text: "A program downloads the workbook that Japan’s Statistics Bureau publishes each month." },
      { lead: "Read", text: "It finds the price by its labels, not by its place in the sheet: {eggs} yen. If the survey has changed the item’s name or size, it stops." },
      { lead: "Check", text: "It stops if a month we already had is missing, if the newest figure is too old, or if a price moves further than its limit: {limit}% in a month for these eggs." },
      { lead: "Write", text: "Only when every series has passed is anything saved. One bad figure, and the site keeps all its old ones." },
      { lead: "Draw", text: "The build works out the change and writes it into the page, in both languages, with the chart. Your browser then moves the same drawing with the same code." },
    ] },
    { id: "decisions", heading: "Four decisions, and what each one cost", blocks: [
      { lead: "Static pages, no server", text: "The figures change once a month, so nothing needs computing when you visit.", cost: "No account: what you set stays on one device and does not follow you to the next." },
      { lead: "No packages where the figures are fetched", text: "By design, that job alone may write to the repository, so it installs nobody else’s code.", cost: "A spreadsheet reader of {reader} lines to maintain, which knows only what these files use." },
      { lead: "No chart library, no framework", text: "Every chart and picture is drawn by our own code, first in the build, then in your browser. The figures are on the page even without a script.", cost: "Nothing comes ready-made: each axis, label and touch had to be written and tried." },
      { lead: "Stop rather than guess", text: "A gap stays a gap, and an odd figure waits for a person.", cost: "One odd figure, or one silent Japanese office, holds up everything. A silent US office does not." },
    ] },
    { id: "numbers", heading: "In numbers", blocks: [
      { figure: "{series}", text: "official monthly series, from the statistics offices of Japan and the US and the Bank of Japan" },
      { figure: "About {weight} KB", text: "for a first visit in Japanese, in about a dozen requests, all to this site: no trackers, no outside fonts, no cookies" },
      { figure: "0", text: "scripts, styles or pictures from anywhere else, and the page’s own rules forbid them" },
    ] },
    { id: "who", heading: "Who did what", blocks: mine(ABOUT_AUTHOR.en.who) }, // how it was written; how the work was divided and reviewed; what the author decided or overruled
  ],
  ja: [
    { id: "author", heading: "", blocks: [...mine([ABOUT_AUTHOR.ja.line]), { text: "", waits: "launch", show: false }] },
    { id: "mistakes", heading: "言うつもりのなかったこと", intro: "どの場合も、計算は合っていました。間違っていたのは、読んだ人に伝わる内容でした。", blocks: [
      { lead: "はじめは、国どうしの競争", text: `初期の版では、身近なものを買うのに平均的な給与で何分働くかを、日本とアメリカで計算していました。試作の一つは、それを競争にしました。二人が9時に働きはじめ、片方の買い物かごが先にいっぱいになります。数字は一つずつ確かめてありました。${on ? "ところが作者が見て、" : "ところが見た人から、"}「何のためのサイトなのか、日本を見下しているようだ」${on ? "と言いました。" : "と言われました。"}そう言おうと決めた人はいません。何を測るかという選択が、そう語っていました。給与と競争はなくし、今は日本の値段だけで成り立つサイトになっています。` },
      { lead: "次は「投資しなさい」", text: `その次の版には試算がありました。銀行の100円は、20年後に今の73円分。その隣で、毎月の積立は1.48倍に増えていました。こちらは将来の金額のままで、今の価値に直すと1.14倍です。しかも、表示していた利回りは低いほうでもプラスでした。並べて見ると、「お金は減っていく、だから投資を」と読めます。気づいたのは、${on ? "制作とは別のAIセッションで、できあがった画面だけを読んで確かめたときでした。" : "制作とは切り離し、できあがった画面だけを初めて見るつもりで読んだ確認のときでした。"}今はどちらも今のお金の価値で計算し、利回りの幅はマイナスから始まり、元本割れもあると画面に書いています。` },
      { lead: "いちばん高い月からの値下がり", text: "「米は1年で36%値下がり」。計算は正しくても、比べた相手は2019年以降でいちばん高い月でした。2019年と比べると、まだ53%高い値段です。最高値の月と比べるときは必ずそう書く、という決まりにしました。" },
      { lead: "意味の違う言葉", text: `住宅ローンの試算で、「金利が変わらない場合」の線を「据え置き」と呼んでいました。ローンで据え置きといえば、元金を返さない期間のことです。プログラムには見つけられず、${on ? "後にAIのセッションが確認して気づきました" : "後の確認で気づきました"}。` },
    ] },
    { id: "path", heading: "一つの数字が届くまで", intro: "{month}、東京の卵10個は{eggs}円。2019年の平均と比べて{change}です。この数字がここに届くまでの道のりです。", blocks: [
      { lead: "取りに行く", text: "総務省統計局が毎月公表する表計算ファイルを、プログラムがダウンロードします。" },
      { lead: "読む", text: "値段は、表の中の位置ではなく見出しで探します。{eggs}円。調査の品目名や内容量が変わっていれば、そこで止まります。" },
      { lead: "確かめる", text: "すでにある月が消えている、最新の数字が古すぎる、値段が限度を超えて動いた。そのどれかなら止まります。この卵の限度は、1か月に{limit}%です。" },
      { lead: "書き込む", text: "すべての系列が確認を通ったときだけ保存します。一つでもおかしければ、サイトはそれまでの数字のままです。" },
      { lead: "描く", text: "変化率を計算し、グラフと一緒に二つの言語のページに書き込みます。ブラウザは、同じプログラムで同じ絵を動かします。" },
    ] },
    { id: "decisions", heading: "四つの判断と、その代償", blocks: [
      { lead: "サーバーを持たない", text: "数字が変わるのは月に1回です。ページを開くたびに計算するものはありません。", cost: "会員登録がないので、決めた数字は一つの端末に残るだけで、別の端末には引き継がれません。" },
      { lead: "数字を集める処理に、外部のパッケージを使わない", text: "保管場所に書き込めるのはこの処理だけ、という設計です。だから他人のプログラムは入れません。", cost: "{reader}行の表計算ファイル読み取りプログラムを、自分たちで保守します。読めるのは、ここで使うファイルの形だけです。" },
      { lead: "グラフのライブラリーもフレームワークも使わない", text: "グラフも絵も、自前のプログラムで描きます。まずページをつくるときに、次にブラウザの中で。スクリプトが動かなくても、数字は読めます。", cost: "できあいの部品がありません。目盛りも、文字も、指の動きも、一つずつ書いて試しました。" },
      { lead: "推測するより、止まる", text: "数字がない月は空けておき、おかしな数字は人が見るまで待ちます。", cost: "おかしな数字や、日本の機関の無応答が一つあれば、すべて待ちます。アメリカの無応答では待ちません。" },
    ] },
    { id: "numbers", heading: "数字で見ると", blocks: [
      { figure: "{series}", text: "の月次系列。日本とアメリカの統計機関と、日本銀行が公表したものです" },
      { figure: "約{weight} KB", text: "日本語で初めて開いたときの通信量。約{requests}回の要求は、すべてこのサイトあてです。追跡も、外部のフォントも、クッキーもありません" },
      { figure: "0", text: "よそから読み込むスクリプト、スタイル、画像の数。ページ自身の設定で禁じています" },
    ] },
    { id: "who", heading: "だれが何をしたか", blocks: mine(ABOUT_AUTHOR.ja.who) },
  ],
  };
};
export const HOW_BUILT = howBuilt(isReady(AUTHOR));

/** The parts as the page shows them. One whose blocks all wait is left out, its heading too. */
export function shown(parts: Part[]): Part[] {
  return parts.map((part) => ({ ...part, blocks: part.blocks.filter(({ waits, show }) => !waits || show) })).filter(({ blocks }) => blocks.length > 0).map((part) => {
    if (part.blocks.some(({ text }) => text === "")) throw new Error(`how-built: a sentence of "${part.id}" is switched on but not written`);
    return part;
  });
}
