// The rules behind "What is left of my pay": every rate, bracket, grade and ceiling, each with its page, the day it was
// read, and from when to when it holds. Nothing here is worked out. When a rule has run out: enter the new one, read all
// the others again, and set YEAR. "Dates to keep" in pipeline/README.md says what comes when.
/** The year whose rules these are; the page names it. */
export const YEAR = 2026;

interface Rule<T> {
  value: T;
  /** Days, as YYYY-MM-DD. */
  from: string;
  /** The last day for which the rule is known to hold; null when its page names no end. */
  until: string | null;
  read: string;
  page: string;
}
const rule = <T>(value: T, from: string, until: string | null, page: string, read = "2026-12-31"): Rule<T> => ({ value, from, until, read, page });

const KENPO = "https://www.kyoukaikenpo.or.jp/assets/R8_13tokyo.pdf", YEAR_END = "https://www.nta.go.jp/publication/pamph/gensen/nencho2026/pdf/nencho_all.pdf", PENSION = "https://www.nenkin.go.jp/service/kounen/hokenryo/ryogaku/ryogakuhyo/20200825.html";
const BRACKETS = "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm", WORK = "https://www.mhlw.go.jp/content/001692566.pdf", HOME = "https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/150790_06.html", TOKYO = "https://www.tax.metro.tokyo.lg.jp/kazei/life/kojin_ju", WARD = "https://www.city.ota.tokyo.jp/seikatsu/zeikin/kazei/keisannosikumi.html";
const k = (list: number[]) => list.map((v) => v * 1000);

export const RULE = {
  /** Shares of the standard monthly pay; the employee pays half. */
  health: rule(0.0985, "2026-03-01", "2027-02-28", KENPO),
  /** From 40 to 64. */
  care: rule(0.0162, "2026-03-01", "2027-02-28", KENPO),
  childSupport: rule(0.0023, "2026-04-01", "2027-03-31", KENPO),
  /** The standard monthly pays, and the monthly pay at which each begins. */
  grades: rule({
    standard: k([58, 68, 78, 88, 98, 104, 110, 118, 126, 134, 142, 150, 160, 170, 180, 190, 200, 220, 240, 260, 280, 300, 320, 340, 360, 380, 410, 440, 470, 500, 530, 560, 590, 620, 650, 680, 710, 750, 790, 830, 880, 930, 980, 1030, 1090, 1150, 1210, 1270, 1330, 1390]),
    from: k([0, 63, 73, 83, 93, 101, 107, 114, 122, 130, 138, 146, 155, 165, 175, 185, 195, 210, 230, 250, 270, 290, 310, 330, 350, 370, 395, 425, 455, 485, 515, 545, 575, 605, 635, 665, 695, 730, 770, 810, 855, 905, 955, 1005, 1055, 1115, 1175, 1235, 1295, 1355]),
  }, "2026-03-01", "2027-02-28", KENPO),
  pension: rule(0.183, "2017-09-01", null, PENSION),
  /** Its lowest and highest standard pay. The highest becomes 680,000 on 2027-09-01, 710,000 a year later, 750,000 on
   *  2029-09-01 (law of 2025-06-13): https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000147284_00024.html */
  pensionGrades: rule({ lowest: 88_000, highest: 650_000 }, "2020-09-01", "2027-08-31", PENSION),
  /** The employee's part; 0.006 in farming, sake brewing and building. */
  employment: rule(0.005, "2026-04-01", "2027-03-31", WORK),

  /** The least that comes off a salary before tax, special addition included, for income tax. The table above it: takehome-math.ts. */
  salaryLeast: rule(740_000, "2026-01-01", "2027-12-31", YEAR_END),
  /** Income up to, deduction. 租税特別措置法 41条の16の2; other steps from 2028. */
  basic: rule([[4_890_000, 1_040_000], [6_550_000, 670_000], [23_500_000, 620_000], [24_000_000, 480_000], [24_500_000, 320_000], [25_000_000, 160_000]] as [upTo: number, off: number][], "2026-01-01", "2027-12-31", YEAR_END),
  dependant: rule(380_000, "2026-01-01", null, YEAR_END),
  /** Taxable income up to, rate, and what comes off. */
  brackets: rule([[1_950_000, 0.05, 0], [3_300_000, 0.1, 97_500], [6_950_000, 0.2, 427_500], [9_000_000, 0.23, 636_000], [18_000_000, 0.33, 1_536_000], [40_000_000, 0.4, 2_796_000], [Infinity, 0.45, 4_796_000]] as [upTo: number, rate: number, off: number][], "2015-01-01", null, BRACKETS),
  /** On top of income tax; from 2027 split between two taxes, the same in all. */
  onTop: rule(0.021, "2013-01-01", null, BRACKETS),

  /** Resident tax, in the terms of the pay it falls on: a year's pay is taxed from June of the next year. */
  resident: rule({ rate: 0.1, flat: 5000 }, "2023-01-01", null, HOME),
  residentOff: rule({ basic: 430_000, dependant: 330_000 }, "2020-01-01", null, TOKYO),
  /** The adjustment (調整控除): the gap to the older deductions, for oneself and for a dependant, and its share.
   *  The gap stands in the law in force on 2026-12-31 (地方税法 314条の6). */
  residentGap: rule({ basic: 50_000, dependant: 50_000, share: 0.05, upTo: 2_000_000 }, "2025-01-01", null, WARD),
  /** The least that comes off a salary, for resident tax: tax years 2027 and 2028. */
  residentSalaryLeast: rule(740_000, "2026-01-01", "2027-12-31", "https://www.soumu.go.jp/main_content/001053325.pdf"),
} as const;

/** The rules with a last day, the first to run out first. */
export const RULES: { id: string; until: string; page: string }[] = Object.entries(RULE).flatMap(([id, { until, page }]) => (until ? [{ id, until, page }] : [])).sort((a, b) => a.until.localeCompare(b.until));
/** True from the day after the first rule has run out. The page then says that it still counts by the rules of YEAR. */
export const ranOut = (today: string): boolean => today > RULES[0]!.until;

/** Whom the page About names. */
export const OFFICES: { en: string; ja: string; page: string }[] = [
  { en: "National Tax Agency", ja: "国税庁", page: YEAR_END },
  { en: "Japan Pension Service", ja: "日本年金機構", page: PENSION },
  { en: "Japan Health Insurance Association", ja: "全国健康保険協会（協会けんぽ）", page: KENPO },
  { en: "Ministry of Health, Labour and Welfare", ja: "厚生労働省", page: WORK },
  { en: "Ministry of Internal Affairs and Communications", ja: "総務省", page: HOME },
  { en: "Tokyo Metropolitan Government, Bureau of Taxation", ja: "東京都主税局", page: TOKYO },
  { en: "Ota City, Tokyo", ja: "東京都大田区", page: WARD },
];
