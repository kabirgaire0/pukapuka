// SERIES: the hand-written half of each registry row, and how each series is fetched.
// pipeline/run.ts generates data/registry.json from this list. Every label, unit and
// name on the site comes from here, thing-list.ts or cpi-list.ts, never from a provider's answer.
//
// Where the wording comes from (the project's research notes):
//   licence and credit   R2, data sources and licences (the licence matrix)
//   the US route         X13, the series inventory (route B)
//   the Japanese row     SE1, the spike on Japan's prices
//   the second routes    the plan (contract point 8)
//   max_step             the review of the first slice: the largest real steps since 2019 are
//                        32.4% (US, 2020-04) and 8.3% (Tokyo, 2023-03); for every other series it stands beside the limit
// No second route for the US rows. DBnomics' terms, https://docs.db.nomics.world/legal-terms/, read on 2026-12-30: its
// datasets are under the Open Database License, the data in them under the terms of their first source; nothing is said
// about programs. The robots.txt of its API shuts all robots out, so it is not used.
// "Read by a session": on a page that lets programs in; how, stands in research/factcheck/reading-list-check.md. A note that
// calls something "unread" stops the release (scripts/check-release.ts).
import type { SeriesDef } from "./contract.ts";
import { CPI, CPI_SERIES } from "./cpi-list.ts";
import { listingUrl } from "./sources/estat-rps.ts";

const READ = "read by a session on 2026-12-31";
/**
 * scripts/check-release.ts reads this sentence and stops the release at it. Only the owner's own answer changes it, with its day, to one of:
 *   Terms of the data service: read by the site's owner on 2027-01-03.
 *   Terms of the data service: unread; the site's owner accepted on 2027-01-03 to go out without that.
 */
const US_TERMS = "Terms of the data service: unread; the site's owner accepted on 2026-12-31 to go out without that.";

/** What the rows of the US average prices have in common. */
const US_PRICES = {
  kind: "published",
  country: "US",
  source: "U.S. Bureau of Labor Statistics, Average Price Data",
  route: "BLS Public Data API, version 1, without a key: POST https://api.bls.gov/publicAPI/v1/timeseries/data/",
  check_route: null,
  reference: true,
  frequency: "M",
  decimals: 3,
  seasonal_basis: "not adjusted",
  place: "U.S. city average",
  licence: `Public domain (CC0 1.0), as the US government's catalogue lists the "Average Price Data": https://catalog.data.gov/dataset/consumer-price-index-cpi, ${READ}. That does not cover the terms of the data service, and the office's own terms page refuses programs. ${US_TERMS}`,
  credit: "Source: U.S. Bureau of Labor Statistics. The catalogue asks for no credit; whether the office wishes for a sentence of its own is not known.",
  specification: null,
  max_revised: 3,
  notes: "No value for 2025-10: the provider marks it \"Data unavailable due to the 2025 lapse in appropriations\".",
  events: [],
} as const satisfies Partial<SeriesDef>;

/** What the rows of Tokyo's prices have in common. */
const TOKYO_PRICES = {
  kind: "published",
  country: "JP",
  source: "Statistics Bureau of Japan, Retail Price Survey",
  route: "e-Stat listing page of the month, then file-download of the workbook that holds the item; no account",
  // The database view of the same table, opened for the notes on data sources.
  source_url: "https://www.e-stat.go.jp/dbview?sid=0003421913",
  check_route: "Statistics Bureau of Japan, Retail Price Survey, Table 2 (Tokyo ward area)",
  reference: true,
  frequency: "M",
  decimals: 0,
  seasonal_basis: "not adjusted",
  place: "Tokyo ward area",
  licence: "Public Data License 1.0 (公共データ利用規約 第1.0版) of the Statistics Bureau of Japan, https://www.stat.go.jp/info/riyou.html, and the e-Stat terms of use, https://www.e-stat.go.jp/terms-of-use: reuse is allowed, commercial use included, with the source named.",
  // The terms ask for the address and the date used beside this line; the row carries both.
  credit: "出典：「小売物価統計調査」（総務省統計局）",
  specification: null,
  max_revised: 3,
  events: [],
} as const satisfies Partial<SeriesDef>;

/** What the rows of the Bank of Japan have in common. */
const BANK = {
  kind: "published",
  country: "JP",
  source: "Bank of Japan, Time-Series Data Search",
  source_url: "https://www.stat-search.boj.or.jp/index_en.html",
  route: "The bank's documented API, without a key: https://www.stat-search.boj.or.jp/api/v1/getDataCode, one request a run for each series",
  check_route: null,
  reference: true,
  frequency: "M",
  seasonal_basis: "not adjusted",
  licence: "The bank's notice on the use of the API, https://www.stat-search.boj.or.jp/info/api_notice_en.pdf: automated use is allowed, not too often; a fixed credit sentence, and an email to the bank when the site is released.",
  credit: 'This service uses the API provided by the "Bank of Japan Time-Series Data Search." The Bank of Japan does not guarantee the content of the service.',
  events: [],
  specification: null,
  max_revised: 3,
  known: [],
} satisfies Partial<SeriesDef>;

/** What the thirteen rows of the price index have in common. */
const INDEX = {
  kind: "published",
  country: "JP",
  source: "Statistics Bureau of Japan, Consumer Price Index",
  source_url: "https://www.e-stat.go.jp/stat-search/files?toukei=00200573",
  route: "e-Stat file-download statInfId=000040482943, fileKind=1: one file with every month since 1970; no account",
  check_route: "Statistics Bureau of Japan, Statistics Dashboard",
  reference: true,
  unit: CPI.base,
  decimals: 1,
  frequency: "M",
  seasonal_basis: "not adjusted",
  place: "Japan",
  licence: TOKYO_PRICES.licence,
  credit: "出典：「消費者物価指数」（総務省統計局）",
  events: [],
  specification: null,
  range: [10, 200],
  max_revised: 3,
  known: [],
  first: "1970-01",
} satisfies Partial<SeriesDef>;

/** Both pages of the National Tax Agency were read on 2026-12-30. */
const TAX_RATES = "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shohi/6102.htm";
const TAX_CUT = "https://www.nta.go.jp/taxes/shiraberu/zeimokubetsu/shohi/keigenzeiritsu/zeiritsuhikisage.htm";
const FOOD_TAX_SOURCE = `Tax events: National Tax Agency of Japan, ${TAX_RATES} and ${TAX_CUT}`;

/**
 * Japan's consumption tax on food, by the law of 2026-12-14. The page shows an event once its month is in the data,
 * so the note is written for that day. A person checks the law in March 2027 (README.md). The way back to 8% in 2029
 * is left out: it is too far off to be stated by itself.
 */
const FOOD_TAX: SeriesDef["events"] = [
  {
    month: "2027-04",
    kind: "tax",
    note: {
      en: "Japan's consumption tax on food fell from 8% to 1% on 1 April 2027, for two years. The price includes it.",
      ja: "2027年4月1日から2年間、飲食料品の消費税率が8％から1％に引き下げられました。価格は税込みです。",
    },
    source: TAX_CUT,
  },
];
/** The rise of 2019, for what is not food in the law: petrol, and alcohol. For electricity and gas a transition held, whose month we have not looked up. */
const STANDARD_TAX: SeriesDef["events"] = [
  {
    month: "2019-10",
    kind: "tax",
    note: {
      en: "Japan's consumption tax rose from 8% to 10% on 1 October 2019. The price includes it. Food stayed at 8%.",
      ja: "2019年10月1日に消費税率が8％から10％に引き上げられました。価格は税込みです。飲食料品は8％のままでした。",
    },
    source: TAX_RATES,
  },
];

/**
 * The months in which the survey gave an item to another product, as its tables mark them (銘柄改正年月). They do not say
 * in one word what changed, so the note does not either.
 */
const changedIn = (...months: string[]): SeriesDef["events"] => months.map((month) => ({
  month,
  kind: "definition",
  note: {
    en: "The survey changed the product that it prices. A step in this month may not be a change of price.",
    ja: "調査の対象となる商品（銘柄）が変わりました。この月の差は、値段の変化とは限りません。",
  },
  source: listingUrl(month),
}));

const METI = "https://www.meti.go.jp/press/", CAO = "https://www5.cao.go.jp/", NOTE_23 = `${CAO}j-j/cr/cr24-4/chr24-4_03-01.html`;
const PM = "https://www.kantei.go.jp/jp/105/statement/2026/1029kaiken.html"; // the Prime Minister, 2026-10-29: on the winter's discount and on petrol
/** The survey's months whose bills held the government's discount, a month after the months of use; a page that was read; and the ministry's announcement, which was not. */
const DISCOUNTS = [
  ["2023-02", "2024-06", NOTE_23, "2022/12/20221216004/20221216004.html"],
  ["2024-09", "2024-11", NOTE_23, "2024/07/20240729001/20240729001.html"],
  ["2025-02", "2025-04", NOTE_23, "2024/12/20241220003/20241220003.html"],
  ["2025-08", "2025-10", `${CAO}keizai-shimon/kaigi/minutes/2025/1001_shiryo01.pdf`, "2025/06/20250625005/20250625005.html"],
  ["2026-02", "2026-04", `${CAO}keizai-shimon/kaigi/minutes/2025/1205_shiryo01.pdf`, "2025/12/20251216005/20251216005.html"],
  ["2026-08", "2026-10", "https://www.cao.go.jp/minister/2602_m_kiuchi/20260804kaiken.html", "2026/06/20260612003/20260612003.html"],
  ["2027-01", "2027-03", PM, "2026/11/20261126005.html"],
] as const;
const DISCOUNT: SeriesDef["events"] = DISCOUNTS.map(([month, until, source]) => ({
  month,
  until,
  kind: "support",
  note: {
    en: "A government discount on electricity and gas lowered this price in these months.",
    ja: "この期間は、政府による電気・ガス料金の値引きが価格を下げています。",
  },
  source,
}));
const DISCOUNT_SOURCE = `The months of the discount rest on pages of the Cabinet Office and the Prime Minister's Office, ${READ}; each event names its own. The page for 2026-08 to 2026-10 says "from July to September" without saying that these are the months of use, and the one for 2027-01 to 2027-03 announces the discount in advance and leaves March's use open. The ministry's own announcements were not opened, as its site refuses programs: ${DISCOUNTS.map(([, , , page]) => METI + page).join(" ")}`;

type Hand = Pick<SeriesDef, "range" | "max_step"> & Partial<SeriesDef>;
/** A US average price. */
const us = (name: string, seriesId: string, per: string, hand: Hand): SeriesDef => ({
  ...US_PRICES, id: `us.bls.ap.${name}`, source_id: seriesId, source_url: `https://data.bls.gov/timeseries/${seriesId}`, unit: `USD per ${per}`, known: [], fetch: { via: "bls", seriesId }, ...hand,
});
/** A price in Tokyo. Its months until 2025-11 are a seed from Table 2, so that table is no second route for them. */
const tokyo = (name: string, itemCode: string, per: string, hand: Hand): SeriesDef => ({
  ...TOKYO_PRICES, id: `jp.rps.tokyo.${name}`, source_id: `00200571 / city table / item ${itemCode} / area 13100`, unit: `JPY per ${per}, tax included`,
  check_route: `${TOKYO_PRICES.check_route}, though not for all months: the months until 2025-11 are a seed from that table, and those until 2026-10 came from it too, until a run has read them again`,
  notes: "", known: [], fetch: { via: "estat-rps", itemCode }, ...hand,
});
/** A food: the tax of 2027 is its last event. */
const food = (name: string, itemCode: string, per: string, { events = [], notes, ...hand }: Hand): SeriesDef =>
  tokyo(name, itemCode, per, { ...hand, events: [...events, ...FOOD_TAX], notes: [notes, FOOD_TAX_SOURCE].filter(Boolean).join(" ") });
const noFigure = (months: string): Partial<SeriesDef> => ({ notes: `${US_PRICES.notes} The provider gives none for ${months} either.` });

export const SERIES: SeriesDef[] = [
  {
    ...US_PRICES,
    id: "us.bls.ap.eggs",
    source_id: "APU0000708111",
    // The provider's usual address for one series. Its site refuses scripts, so no
    // session has opened these pages: a person opens each once before launch.
    source_url: "https://data.bls.gov/timeseries/APU0000708111",
    unit: "USD per dozen",
    range: [0.5, 12],
    max_step: 50,
    known: [],
    fetch: { via: "bls", seriesId: "APU0000708111" },
  },
  {
    ...TOKYO_PRICES,
    id: "jp.rps.tokyo.eggs",
    // No single identifier exists: survey, table (主要品目の都市別小売価格), item and area (東京都区部).
    source_id: "00200571 / city table / item 1341 / area 13100",
    unit: "JPY per pack of 10, tax included",
    notes: `No change of definition since 2019-01: the survey's specification for eggs (鶏卵, 1パック･10個) was last revised in 2018-01. ${FOOD_TAX_SOURCE}`,
    events: FOOD_TAX,
    range: [100, 1000],
    max_step: 15,
    known: [],
    fetch: { via: "estat-rps", itemCode: "1341" },
  },
  {
    ...US_PRICES,
    id: "us.bls.ap.milk",
    source_id: "APU0000709112",
    source_url: "https://data.bls.gov/timeseries/APU0000709112",
    unit: "USD per gallon",
    range: [1, 12],
    max_step: 15, // largest real step since 2019: 4.8%, 2022-05
    known: [],
    fetch: { via: "bls", seriesId: "APU0000709112" },
  },
  {
    ...TOKYO_PRICES,
    id: "jp.rps.tokyo.milk",
    source_id: "00200571 / city table / item 1303 / area 13100",
    unit: "JPY per carton of 1,000 mL, tax included",
    notes: `One revision since 2019-01: the wording of 2026-01, see events. ${FOOD_TAX_SOURCE}`,
    events: [{
      month: "2026-01",
      kind: "wording",
      note: {
        en: "The survey reworded this item: a 1,000 mL paper container became a 1,000 mL paper carton. The price was the same in both months.",
        ja: "調査の銘柄の表記が「紙容器入り（1,000mL入り）」から「紙パック入り（1,000mL入り）」に変わりました。前後の月の価格は同じです。",
      },
      source: listingUrl("2026-01"),
    }, ...FOOD_TAX],
    range: [100, 800],
    max_step: 25, // 10.8%, 2022-11
    known: [],
    fetch: { via: "estat-rps", itemCode: "1303" },
  },
  {
    ...US_PRICES,
    id: "us.bls.ap.bread",
    source_id: "APU0000702111",
    source_url: "https://data.bls.gov/timeseries/APU0000702111",
    unit: "USD per pound",
    range: [0.5, 6],
    max_step: 20, // 7.7%, 2021-09
    known: [],
    fetch: { via: "bls", seriesId: "APU0000702111" },
  },
  {
    ...TOKYO_PRICES,
    id: "jp.rps.tokyo.bread",
    source_id: "00200571 / city table / item 1021 / area 13100",
    unit: "JPY per kilogram, tax included",
    notes: `No revision of the item is marked in the monthly tables since 2020-12. ${FOOD_TAX_SOURCE}`,
    events: FOOD_TAX,
    range: [200, 1500],
    max_step: 15, // 5.6%, 2023-07
    known: [],
    fetch: { via: "estat-rps", itemCode: "1021" },
  },
  {
    ...US_PRICES,
    id: "us.bls.ap.petrol",
    source_id: "APU000074714",
    source_url: "https://data.bls.gov/timeseries/APU000074714",
    unit: "USD per gallon",
    notes: "Unleaded regular. Taxes on fuel are in the price. 2025-10 has a value, unlike the food prices.",
    range: [1, 15],
    max_step: 45, // 25.4%, 2026-03
    known: [],
    fetch: { via: "bls", seriesId: "APU000074714" },
  },
  {
    ...TOKYO_PRICES,
    id: "jp.rps.tokyo.petrol",
    source_id: "00200571 / city table / item 7301 / area 13100",
    unit: "JPY per litre, tax included",
    notes: `No revision of the item is marked in the monthly tables since 2020-12. Regular; self-service stations are not in the survey. Taxes on fuel are in the price. Tax event: National Tax Agency of Japan, ${TAX_RATES} . The sentence on the subsidy since 2022 rests on two pages ${READ}: the Board of Audit's report on 2022, https://report.jbaudit.go.jp/org/r04/2022-r04-0633-0.htm , and the Prime Minister on 2026-10-29, ${PM} . The energy agency's own page was not opened, as its site refuses programs: https://www.enecho.meti.go.jp/about/special/johoteikyo/gasoline_price_shien_2025.html`,
    events: STANDARD_TAX,
    range: [80, 500],
    max_step: 30, // 15.9%, 2026-03
    known: [],
    fetch: { via: "estat-rps", itemCode: "7301" },
  },
  // The 17 things that came later. Behind each limit stands the largest real step since 2019.
  us("rice", "APU0000701312", "pound", { range: [0.3, 4], max_step: 15, ...noFigure("2020-04") }), // 7.1%, 2021-11
  food("rice", "1002", "bag of 5 kg", { range: [1000, 12_000], max_step: 30 }), // 20.3%, 2024-10
  us("spaghetti", "APU0000701322", "pound", { range: [0.5, 5], max_step: 30 }), // 19.7%, 2021-06
  food("spaghetti", "1042", "kilogram", { range: [250, 1600], max_step: 20, events: changedIn("2025-10") }), // 10.7%, 2022-08
  us("flour", "APU0000701111", "pound", { range: [0.2, 2], max_step: 30, ...noFigure("2020-04") }), // 18.9%, 2021-06
  food("flour", "1071", "bag of 1 kg", { range: [120, 1000], max_step: 18 }), // 8.8%, 2020-06
  us("butter", "APU0000FS1101", "pound", { range: [1.5, 12], max_step: 20 }), // 10.0%, 2025-11
  food("butter", "1321", "box of 200 g", { range: [200, 1500], max_step: 18 }), // 9.7%, 2023-04
  us("cheese", "APU0000710211", "pound", { range: [2, 12], max_step: 15 }), // 5.7%, 2022-11
  food("cheese", "1331", "100 g", { range: [80, 700], max_step: 18, events: changedIn("2022-09") }), // 9.6%, 2025-03
  us("sugar", "APU0000715211", "pound", { range: [0.3, 3], max_step: 15 }), // 6.8%, 2026-11
  food("sugar", "1632", "bag of 1 kg", { range: [100, 700], max_step: 12 }), // 5.3%, 2023-09
  us("chicken", "APU0000706212", "pound", { range: [0.7, 5], max_step: 18 }), // 8.6%, 2022-08
  food("chicken", "1221", "100 g", { range: [60, 400], max_step: 12 }), // 4.4%, 2022-11
  us("beef", "APU0000703511", "pound", { range: [3, 25], max_step: 25 }), // 13.9%, 2020-05
  food("beef", "1203", "100 g", { range: [120, 1000], max_step: 15 }), // 7.2%, 2020-05
  us("bacon", "APU0000704111", "pound", { range: [2.5, 18], max_step: 18 }), // 8.9%, 2023-09
  food("bacon", "1271", "100 g", { range: [100, 700], max_step: 12 }), // 4.1%, 2024-10
  us("bananas", "APU0000711211", "pound", { range: [0.3, 2], max_step: 12 }), // 4.4%, 2021-01
  food("bananas", "1581", "kilogram", { range: [120, 900], max_step: 15, events: changedIn("2020-01", "2026-07") }), // 7.6%, 2025-01
  us("potatoes", "APU0000712112", "pound", { range: [0.35, 3], max_step: 28, ...noFigure("2020-03, 2020-04 and 2025-11") }), // 16.5%, 2025-12
  food("potatoes", "1412", "kilogram", { range: [150, 1600], max_step: 40 }), // 26.0%, 2020-09
  us("tomatoes", "APU0000712311", "pound", { range: [0.8, 7], max_step: 35, ...noFigure("2020-03 and 2020-04") }), // 21.5%, 2026-11
  food("tomatoes", "1436", "kilogram", { range: [250, 3000], max_step: 60 }), // 43.1%, 2024-09
  us("coffee", "APU0000717311", "pound", { range: [2, 25], max_step: 12, notes: `${US_PRICES.notes} The provider's figures begin in 2019-10.` }), // 5.5%, 2022-05
  food("coffee", "1922", "100 g", { range: [60, 900], max_step: 35, events: changedIn("2021-10", "2022-04", "2023-09", "2026-05") }), // 24.5%, 2025-10
  us("chips", "APU0000718311", "16 oz", { range: [2, 16], max_step: 15 }), // 6.9%, 2019-11
  food("chips", "1783", "100 g", { range: [70, 600], max_step: 20, events: changedIn("2025-08") }), // 10.6%, 2019-10
  us("beer", "APU0000720111", "16 fl oz", { range: [0.7, 5], max_step: 10 }), // 3.8%, 2024-11
  tokyo("beer", "2021", "pack of six cans of 350 mL", { range: [500, 3000], max_step: 15, events: STANDARD_TAX, notes: `Alcohol is not food in the tax law, so the cut of 2027 does not touch it. Changes of the tax on beer itself are not listed. Tax event: National Tax Agency of Japan, ${TAX_RATES}` }), // 7.5%, 2022-10
  us("electricity", "APU000072610", "kilowatt-hour", { range: [0.07, 0.6], max_step: 12 }), // 4.4%, 2025-06
  tokyo("electricity", "3511", "month, a model bill", { range: [5000, 45_000], max_step: 30, events: [...changedIn("2025-01"), ...DISCOUNT].sort((a, b) => (a.month < b.month ? -1 : 1)), notes: `The bill was for 441 kWh until 2024-12 and is for 402 kWh since. ${DISCOUNT_SOURCE}` }), // 18.6%, 2023-02
  us("gas", "APU000072620", "therm", { range: [0.4, 6], max_step: 22 }), // 11.5%, 2023-02
  tokyo("gas", "3605", "month, a model bill for 1,465.12 MJ", { range: [2000, 20_000], max_step: 22, events: DISCOUNT, notes: DISCOUNT_SOURCE }), // 12.9%, 2026-11
  {
    ...BANK,
    id: "jp.boj.usdjpy",
    source_id: "FM08 / FXERM07",
    unit: "JPY per USD",
    decimals: 2,
    place: "Tokyo market, spot rate at 17:00",
    notes: "The average of the month.",
    range: [70, 300],
    max_step: 20, // 7.3%, 2024-08
    fetch: { via: "boj", code: "FXERM07" },
  },
  {
    ...BANK,
    id: "jp.boj.deposit",
    source_id: "IR02 / DLDR121N",
    unit: "per cent a year",
    decimals: 3,
    place: "Japan, average of the rates that banks post",
    notes: "Ordinary deposits.",
    range: [0, 10],
    step_in: "points",
    max_step: 0.2, // 0.069, the largest since 2022-04
    first: "2022-04",
    fetch: { via: "boj", code: "DLDR121N" },
  },
  {
    ...BANK,
    id: "jp.boj.deposit-1year",
    source_id: "IR02 / DLDR43TL61YN",
    unit: "per cent a year",
    decimals: 3,
    place: "Japan, average of the rates that banks post",
    notes: "Time deposits of one year, below three million yen.",
    range: [0, 10],
    step_in: "points",
    max_step: 0.25, // 0.083
    first: "2022-04",
    fetch: { via: "boj", code: "DLDR43TL61YN" },
  },
  {
    ...BANK,
    id: "jp.boj.loans-long",
    source_id: "IR04 / DLLR2CIDBNL3",
    unit: "per cent a year",
    decimals: 3,
    place: "Japan, domestically licensed banks",
    notes: "New long-term loans, to companies too: not a mortgage rate.",
    range: [0, 15],
    step_in: "points",
    max_step: 0.7, // 0.356
    fetch: { via: "boj", code: "DLLR2CIDBNL3" },
  },
  ...CPI_SERIES.map(({ id, code, name, words, weight, max_step }): SeriesDef => ({
    ...INDEX,
    id,
    source_id: `000040482943 / ${code}`,
    notes: `${words.en} (${name}). Weight ${weight} of 10,000.`,
    max_step,
    fetch: { via: "cpi", code },
  })),
];
