// THINGS: the hand-written half of each thing's file: names, amounts, the match between the two countries, and the
// factors from a published figure to the price of the amount. pipeline/run.ts adds prices and marks and writes data/things/<id>.json.
// The match comes from X1 (matched items) and the notes on the 17 later items; the Japanese words are a draft for the user.
import type { Point, SeriesEvent, SeriesFile, ThingFile, ThingPrices } from "./contract.ts";
import { CONTRACT_VERSION, HISTORY_START } from "./contract.ts";

type PricesDef = Omit<ThingPrices, "prices">;
export type ThingDef = Omit<ThingFile, "contract" | "marks" | "JP" | "US"> & { JP: PricesDef; US: PricesDef };

// Exact by definition, but for the therm, which has more digits than any price here.
const LITRES_IN_A_GALLON = 3.785411784;
const MILLILITRES_IN_A_PINT = 473.176473;
const GRAMS_IN_A_POUND = 453.59237;
const MEGAJOULES_IN_A_THERM = 105.505585;

const times = (factor: number): PricesDef["to_amount"] => [{ from: HISTORY_START, factor }];
const WHOLE: ThingDef["share"] = { en: [1, 1], ja: [1, 1] };

export const THINGS: ThingDef[] = [
  {
    id: "eggs",
    group: "kitchen",
    name: { en: "Eggs", ja: "卵" },
    amount: { en: "a dozen", ja: "10個" },
    share: { en: [1, 1], ja: [10, 12] },
    match: "good",
    note: {
      en: "Japan: consumption tax included; white eggs, mixed sizes, Tokyo ward area. They are sold there in tens, and this site works out the dozen. United States: Grade A large, one dozen, city average.",
      ja: "日本：消費税込み、白色卵、1パック10個入り、サイズ混合、東京都区部。アメリカ：グレードA・ラージ、全米都市平均。アメリカではダース単位で売られ、10個分は当サイトの計算です。",
    },
    JP: { series: "jp.rps.tokyo.eggs", to_amount: times(1.2) },
    US: { series: "us.bls.ap.eggs", to_amount: times(1) },
  },
  {
    id: "milk",
    group: "kitchen",
    name: { en: "Milk", ja: "牛乳" },
    amount: { en: "1 litre", ja: "1L" },
    share: WHOLE,
    match: "good",
    note: {
      en: "Japan: consumption tax included; milk in a 1-litre paper carton, Tokyo ward area. The survey reworded this item in January 2026; the price did not move. United States: fresh whole milk, fortified, sold by the gallon (3.79 litres), city average.",
      ja: "日本：消費税込み、紙パック入りの牛乳1リットル、東京都区部。2026年1月に調査の銘柄の表記が変わりましたが、価格は変わっていません。アメリカ：全乳（ビタミン強化）、1ガロン（約3.79リットル）単位、全米都市平均。",
    },
    JP: { series: "jp.rps.tokyo.milk", to_amount: times(1) },
    US: { series: "us.bls.ap.milk", to_amount: times(1 / LITRES_IN_A_GALLON) },
  },
  {
    id: "bread",
    group: "kitchen",
    name: { en: "White bread", ja: "食パン" },
    amount: { en: "500 g", ja: "500g" },
    share: WHOLE,
    match: "good",
    note: {
      en: "Japan: consumption tax included; ordinary white loaf bread, priced per kilogram, Tokyo ward area. United States: packaged white pan bread of any size, priced per pound (454 g), city average.",
      ja: "日本：消費税込み、普通の食パン、1キログラム当たりの価格、東京都区部。アメリカ：包装された白い食パン（大きさは問わない）、1ポンド（約454グラム）当たりの価格、全米都市平均。",
    },
    JP: { series: "jp.rps.tokyo.bread", to_amount: times(1 / 2) },
    US: { series: "us.bls.ap.bread", to_amount: times(500 / GRAMS_IN_A_POUND) },
  },
  {
    id: "rice",
    group: "kitchen",
    name: { en: "Rice", ja: "お米" },
    amount: { en: "1 kg", ja: "1kg" },
    share: WHOLE,
    match: "fair",
    note: {
      en: "Japanese short-grain from one region against plain long-grain.",
      ja: "日本は産地・品種の決まった国産米（コシヒカリ以外）、アメリカは長粒米。",
    },
    JP: { series: "jp.rps.tokyo.rice", to_amount: times(1 / 5) },
    US: { series: "us.bls.ap.rice", to_amount: times(1000 / GRAMS_IN_A_POUND) },
  },
  {
    id: "spaghetti",
    group: "kitchen",
    name: { en: "Spaghetti", ja: "スパゲッティ" },
    amount: { en: "500 g", ja: "500g" },
    share: WHOLE,
    match: "good",
    note: {
      en: "Two named brands in Tokyo; any spaghetti or macaroni in the US.",
      ja: "東京は指定2銘柄、アメリカはマカロニも含む。",
    },
    JP: { series: "jp.rps.tokyo.spaghetti", to_amount: times(1 / 2) },
    US: { series: "us.bls.ap.spaghetti", to_amount: times(500 / GRAMS_IN_A_POUND) },
  },
  {
    id: "flour",
    group: "kitchen",
    name: { en: "Flour", ja: "小麦粉" },
    amount: { en: "1 kg", ja: "1kg" },
    share: WHOLE,
    match: "fair",
    note: {
      en: "Cake flour against all-purpose flour.",
      ja: "日本は薄力粉、アメリカは中力粉。",
    },
    JP: { series: "jp.rps.tokyo.flour", to_amount: times(1) },
    US: { series: "us.bls.ap.flour", to_amount: times(1000 / GRAMS_IN_A_POUND) },
  },
  {
    id: "butter",
    group: "kitchen",
    name: { en: "Butter", ja: "バター" },
    amount: { en: "200 g", ja: "200g" },
    share: WHOLE,
    match: "good",
    note: {
      en: "A 200 g box against a pound of sticks.",
      ja: "東京は200グラムの箱、アメリカは1ポンド（約454グラム）単位。",
    },
    JP: { series: "jp.rps.tokyo.butter", to_amount: times(1) },
    US: { series: "us.bls.ap.butter", to_amount: times(200 / GRAMS_IN_A_POUND) },
  },
  {
    id: "cheese",
    group: "kitchen",
    name: { en: "Sliced cheese", ja: "スライスチーズ" },
    amount: { en: "200 g", ja: "200g" },
    share: WHOLE,
    match: "fair",
    note: {
      en: "Processed cheese in both; small bags only in Tokyo.",
      ja: "どちらもプロセスチーズ。東京は7〜8枚入りのみ。",
    },
    JP: { series: "jp.rps.tokyo.cheese", to_amount: times(2) },
    US: { series: "us.bls.ap.cheese", to_amount: times(200 / GRAMS_IN_A_POUND) },
  },
  {
    id: "sugar",
    group: "kitchen",
    name: { en: "Sugar", ja: "砂糖" },
    amount: { en: "1 kg", ja: "1kg" },
    share: WHOLE,
    match: "good",
    note: {
      en: "Soft white sugar against granulated.",
      ja: "日本は上白糖、アメリカはグラニュー糖。",
    },
    JP: { series: "jp.rps.tokyo.sugar", to_amount: times(1) },
    US: { series: "us.bls.ap.sugar", to_amount: times(1000 / GRAMS_IN_A_POUND) },
  },
  {
    id: "chicken",
    group: "meat",
    name: { en: "Chicken leg", ja: "鶏もも肉" },
    amount: { en: "500 g", ja: "500g" },
    share: WHOLE,
    match: "poor",
    note: {
      en: "Poor match: boneless thigh in Tokyo, whole legs with the bone in the US.",
      ja: "比較は不正確：日本は骨なしもも肉、アメリカは骨付きもも肉。",
    },
    JP: { series: "jp.rps.tokyo.chicken", to_amount: times(5) },
    US: { series: "us.bls.ap.chicken", to_amount: times(500 / GRAMS_IN_A_POUND) },
  },
  {
    id: "beef",
    group: "meat",
    name: { en: "Imported beef", ja: "輸入牛肉" },
    amount: { en: "200 g", ja: "200g" },
    share: WHOLE,
    match: "poor",
    note: {
      en: "Poor match: imported chuck or round against US Choice round steak.",
      ja: "比較は不正確：日本は輸入のかたロース・もも、アメリカはチョイス級のもものステーキ。",
    },
    JP: { series: "jp.rps.tokyo.beef", to_amount: times(2) },
    US: { series: "us.bls.ap.beef", to_amount: times(200 / GRAMS_IN_A_POUND) },
  },
  {
    id: "bacon",
    group: "meat",
    name: { en: "Bacon", ja: "ベーコン" },
    amount: { en: "200 g", ja: "200g" },
    share: WHOLE,
    match: "fair",
    note: {
      en: "Different styles and pack sizes.",
      ja: "製法も内容量も異なる。",
    },
    JP: { series: "jp.rps.tokyo.bacon", to_amount: times(2) },
    US: { series: "us.bls.ap.bacon", to_amount: times(200 / GRAMS_IN_A_POUND) },
  },
  {
    id: "bananas",
    group: "fresh",
    name: { en: "Bananas", ja: "バナナ" },
    amount: { en: "1 kg", ja: "1kg" },
    share: WHOLE,
    match: "good",
    note: {
      en: "Same fruit; Tokyo's come from the Philippines.",
      ja: "同じ果物。東京はフィリピン産。",
    },
    JP: { series: "jp.rps.tokyo.bananas", to_amount: times(1) },
    US: { series: "us.bls.ap.bananas", to_amount: times(1000 / GRAMS_IN_A_POUND) },
  },
  {
    id: "potatoes",
    group: "fresh",
    name: { en: "Potatoes", ja: "じゃがいも" },
    amount: { en: "1 kg", ja: "1kg" },
    share: WHOLE,
    match: "good",
    note: {
      en: "Ordinary potatoes in both.",
      ja: "どちらも普通のじゃがいも。",
    },
    JP: { series: "jp.rps.tokyo.potatoes", to_amount: times(1) },
    US: { series: "us.bls.ap.potatoes", to_amount: times(1000 / GRAMS_IN_A_POUND) },
  },
  {
    id: "tomatoes",
    group: "fresh",
    name: { en: "Tomatoes", ja: "トマト" },
    amount: { en: "1 kg", ja: "1kg" },
    share: WHOLE,
    match: "good",
    note: {
      en: "Round tomatoes in both; no cherry tomatoes.",
      ja: "どちらも普通のトマト。ミニトマトは含まない。",
    },
    JP: { series: "jp.rps.tokyo.tomatoes", to_amount: times(1) },
    US: { series: "us.bls.ap.tomatoes", to_amount: times(1000 / GRAMS_IN_A_POUND) },
  },
  {
    id: "coffee",
    group: "treats",
    name: { en: "Ground coffee", ja: "コーヒー" },
    amount: { en: "200 g", ja: "200g" },
    share: WHOLE,
    match: "fair",
    note: {
      en: "Three named brands in small bags against any can or tub.",
      ja: "日本は指定3銘柄の小袋、アメリカは缶など全サイズ。",
    },
    JP: { series: "jp.rps.tokyo.coffee", to_amount: times(2) },
    US: { series: "us.bls.ap.coffee", to_amount: times(200 / GRAMS_IN_A_POUND) },
  },
  {
    id: "chips",
    group: "treats",
    name: { en: "Potato chips", ja: "ポテトチップス" },
    amount: { en: "100 g", ja: "100g" },
    share: WHOLE,
    match: "fair",
    note: {
      en: "Small bags in Tokyo, all sizes in the US.",
      ja: "東京は小袋のみ、アメリカは全サイズ。",
    },
    JP: { series: "jp.rps.tokyo.chips", to_amount: times(1) },
    US: { series: "us.bls.ap.chips", to_amount: times(100 / GRAMS_IN_A_POUND) },
  },
  {
    id: "beer",
    group: "treats",
    name: { en: "Beer", ja: "ビール" },
    amount: { en: "350 mL", ja: "350mL" },
    share: WHOLE,
    match: "poor",
    note: {
      en: "Poor match: named beers in six-packs against all beers, cider and sake; alcohol taxes differ.",
      ja: "比較は不正確：日本は指定銘柄の6缶パック、アメリカはシードルや日本酒も含む。酒税も異なる。",
    },
    JP: { series: "jp.rps.tokyo.beer", to_amount: times(1 / 6) },
    US: { series: "us.bls.ap.beer", to_amount: times(350 / MILLILITRES_IN_A_PINT) },
  },
  {
    id: "petrol",
    group: "energy",
    name: { en: "Petrol", ja: "ガソリン" },
    amount: { en: "1 litre", ja: "1L" },
    share: WHOLE,
    match: "good",
    note: {
      en: "Since 2022 Japan has subsidised petrol for long periods, which kept this price down. Japan: regular petrol, self-service stations not included, Tokyo ward area, tax included. United States: unleaded regular, priced per gallon (3.79 litres), city average. Taxes on fuel are in both prices, and they differ.",
      ja: "日本では2022年以降、長い期間にわたり補助金が価格を抑えています。日本：レギュラーガソリン、セルフ式の給油所を除く、東京都区部、税込み。アメリカ：無鉛レギュラー、1ガロン（約3.79リットル）当たりの価格、全米都市平均。どちらの価格にも燃料への税が含まれ、税額は国によって異なります。",
    },
    JP: { series: "jp.rps.tokyo.petrol", to_amount: times(1) },
    US: { series: "us.bls.ap.petrol", to_amount: times(1 / LITRES_IN_A_GALLON) },
  },
  {
    id: "electricity",
    group: "energy",
    name: { en: "Electricity", ja: "電気" },
    amount: { en: "10 kWh", ja: "10kWh" },
    share: WHOLE,
    match: "fair",
    note: {
      en: "One model bill in Tokyo, basic charge included, against the US average price.",
      ja: "東京は基本料金込みのモデル料金、アメリカは平均単価。",
    },
    JP: { series: "jp.rps.tokyo.electricity", to_amount: [{ from: HISTORY_START, factor: 10 / 441 }, { from: "2025-01", factor: 10 / 402 }] },
    US: { series: "us.bls.ap.electricity", to_amount: times(10) },
  },
  {
    id: "gas",
    group: "energy",
    name: { en: "Piped gas", ja: "都市ガス" },
    amount: { en: "100 MJ", ja: "100MJ" },
    share: WHOLE,
    match: "fair",
    note: {
      en: "One model bill in Tokyo, basic charge included, against the US average price.",
      ja: "東京は基本料金込みのモデル料金、アメリカは平均単価。",
    },
    JP: { series: "jp.rps.tokyo.gas", to_amount: times(100 / 1465.12) },
    US: { series: "us.bls.ap.gas", to_amount: times(100 / MEGAJOULES_IN_A_THERM) },
  },
];

/** Five digits are more than either office prints of a price. */
const rounded = (value: number): number => Number(value.toPrecision(5));

function pricesOf({ series, to_amount }: PricesDef, files: Pick<SeriesFile, "id" | "points">[]): ThingPrices {
  const factorIn = (month: string): number => to_amount.findLast(({ from }) => from <= month)!.factor;
  const prices = (files.find(({ id }) => id === series)?.points ?? []).map((point): Point => {
    const [month, value, mark] = point;
    if (value === null) return [month, null];
    return mark ? [month, rounded(value * factorIn(month)), mark] : [month, rounded(value * factorIn(month))];
  });
  return { series, to_amount, prices };
}

/** `events`: those of Japan's series. New words for the same product are of no use to a reader of the chart. */
export function thingFile({ JP, US, ...words }: ThingDef, files: Pick<SeriesFile, "id" | "points">[], events: readonly SeriesEvent[]): ThingFile {
  return { contract: CONTRACT_VERSION, ...words, marks: events.filter(({ kind }) => kind !== "wording"), JP: pricesOf(JP, files), US: pricesOf(US, files) };
}
