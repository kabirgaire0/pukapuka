// Yen per dollar and the banks' interest rates, month by month, from the Bank of Japan's Time-Series Data Search, through
// its documented service, which needs no key.
//
// The bank's conditions (fixtures/boj/README.md): a fixed credit sentence, an email when the site is
// released, and no excessive access. One request for each series holds every month: four a run.
import type { Month, Point } from "../contract.ts";
import { monthAfter } from "../derive.ts";
import { fetchBytes } from "../http.ts";

const ADDRESS = "https://www.stat-search.boj.or.jp/api/v1/getDataCode?format=json&lang=en";
const MAX_BYTES = 200_000; // 95 months are 2 kB

const DEPOSITS = "Average Interest Rates Posted at Financial Institutions by Type of Deposit";
/** The series we read: its database, and what the answer must say about it, word for word. Another rate or unit would look just as plausible. */
const KNOWN = {
  FXERM07: { db: "FM08", NAME_OF_TIME_SERIES: "US.Dollar/Yen Spot Rate at 17:00 in JST, Average in the Month, Tokyo Market", UNIT: "Yen per U.S. Dollar" },
  DLDR121N: { db: "IR02", NAME_OF_TIME_SERIES: "Ordinary Deposits", UNIT: "percent per annum", CATEGORY: DEPOSITS },
  DLDR43TL61YN: { db: "IR02", NAME_OF_TIME_SERIES: "Time Deposits/ Less than 3 Million Yen /1 Year", UNIT: "percent per annum", CATEGORY: DEPOSITS },
  DLLR2CIDBNL3: { db: "IR04", NAME_OF_TIME_SERIES: "New Loans and Discounts/Long-term Loans/Domestically Licensed Banks", UNIT: "Percent per annum", CATEGORY: "Average Contract Interest Rates on Loans and Discounts" },
} as const;

/** One series: every month since `from`, to the newest one that has a figure. */
export async function fetchBoj(code: string, from: Month, fetchImpl?: typeof fetch): Promise<Point[]> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(from)) throw new Error(`${plain(from)} is not a month`);
  const bytes = await fetchBytes(`${ADDRESS}&db=${known(code).db}&code=${code}&startDate=${from.replace("-", "")}`, { maxBytes: MAX_BYTES }, fetchImpl);
  return parseBoj(new TextDecoder().decode(bytes), code, from);
}

function known(code: string): (typeof KNOWN)[keyof typeof KNOWN] {
  if (!Object.hasOwn(KNOWN, code)) throw new Error(`${plain(code)} is not a series of the Bank of Japan that we know`);
  return KNOWN[code as keyof typeof KNOWN];
}

interface Answer {
  STATUS?: unknown;
  MESSAGE?: unknown;
  NEXTPOSITION?: unknown;
  RESULTSET?: unknown;
}

export function parseBoj(body: string, code: string, from: Month): Point[] {
  const { db: _db, ...expectations } = known(code);
  let answer: Answer | null;
  try {
    answer = JSON.parse(body);
  } catch {
    throw new Error("the Bank of Japan sent something that is not JSON");
  }
  if (answer?.STATUS !== 200) throw new Error(`the Bank of Japan refused: ${plain(answer?.STATUS)}: ${plain(answer?.MESSAGE)}`);
  if (answer.NEXTPOSITION !== null) throw new Error("the Bank of Japan sent only a part of the months");
  const sets = answer.RESULTSET;
  if (!Array.isArray(sets) || sets.length !== 1 || !sets[0]) throw new Error("the Bank of Japan did not answer with one series");
  for (const [key, expected] of Object.entries({ SERIES_CODE: code, FREQUENCY: "MONTHLY", ...expectations })) {
    if (sets[0][key] !== expected) throw new Error(`${key} is "${plain(sets[0][key])}", not as expected`);
  }

  const { SURVEY_DATES: dates, VALUES: values } = sets[0].VALUES ?? {};
  if (!Array.isArray(dates) || !Array.isArray(values)) throw new Error("the months and rates are not lists");
  if (dates.length !== values.length) throw new Error(`${dates.length} months and ${values.length} rates`);
  // The manual says that a month without data is written as null. Only the months still to come may be.
  const count = values.findLastIndex((value) => value !== null) + 1;
  if (count === 0) throw new Error("the Bank of Japan gave no rate");

  const points: Point[] = [];
  let due = from;
  for (let i = 0; i < count; i++) {
    const date: unknown = dates[i], value: unknown = values[i];
    if (typeof date !== "number" || !/^\d{4}(0[1-9]|1[0-2])$/.test(String(date))) throw new Error(`${plain(date)} is not a month`);
    if (String(date) !== due.replace("-", "")) throw new Error(`${due} is missing: ${date} stands in its place`);
    if (typeof value !== "number" || value <= 0) throw new Error(`${due}: ${plain(value)} is not a rate`);
    points.push([due, value]);
    due = monthAfter(due);
  }
  return points;
}

/** Text from outside, made fit for an error message: GitHub Actions takes a log line that begins with "::" as a command. */
const plain = (text: unknown): string => String(text).slice(0, 200).replace(/[^A-Za-z0-9 .,:;/-]/g, "?");
