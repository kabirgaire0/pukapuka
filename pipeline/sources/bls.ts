// United States: average retail prices from the Bureau of Labor Statistics, through its public
// data API, version 1, which needs no key.
//
// From an answer we take years, months, numbers and two footnote codes, each in its exact form.
// Anything we do not expect is an error, and an error ends the run before anything is written.
// What the service does in odd cases, as seen, is written down in fixtures/bls/README.md.
import type { Month, Point } from "../contract.ts";
import { monthAfter } from "../derive.ts";
import { fetchBytes, NoAnswer } from "../http.ts";

const ADDRESS = "https://api.bls.gov/publicAPI/v1/timeseries/data/";
const MAX_BYTES = 2_000_000;

/** From a longer span the service drops the newest years, and still reports success. */
const MAX_YEARS = 10;

/** The one message that is normal: it comes every January, until the year's first figure is out. */
const NO_FIGURE_YET = /^No Data Available for Series \w+ Year: \d{4}$/;

/** Each series from January of `fromYear` to its newest value, all with one request. */
export async function fetchBls(seriesIds: string[], fromYear: number, toYear: number, fetchImpl?: typeof fetch): Promise<Map<string, Point[]>> {
  if (toYear - fromYear >= MAX_YEARS) throw new Error(`${fromYear} to ${toYear} is more than the ${MAX_YEARS} years BLS answers at a time`);
  const body = JSON.stringify({ seriesid: seriesIds, startyear: String(fromYear), endyear: String(toYear) });
  const bytes = await fetchBytes(ADDRESS, { method: "POST", body, contentType: "application/json", maxBytes: MAX_BYTES }, fetchImpl);
  const rows = rowsOf(new TextDecoder().decode(bytes), seriesIds);
  return new Map(seriesIds.map((id) => [id, pointsOf(rows.get(id) ?? [], id, fromYear, toYear)]));
}

/** The points in an answer that holds one series. */
export function parseBls(body: string, seriesId: string, fromYear: number, toYear = 9999): Point[] {
  return pointsOf(rowsOf(body, [seriesId]).get(seriesId) ?? [], seriesId, fromYear, toYear);
}

function pointsOf(rows: unknown[], seriesId: string, fromYear: number, toYear: number): Point[] {
  try {
    return readRows(rows, fromYear, toYear);
  } catch (error) {
    throw new Error(`${seriesId}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

/** A month the answer lacks is `null`, and the last point always has a value. */
function readRows(rows: unknown[], fromYear: number, toYear: number): Point[] {
  const found = new Map<Month, Point>();
  let newest: Month = "";
  for (const row of rows) {
    const { year, period, value, footnotes } = (row ?? {}) as Record<string, unknown>;
    if (!hasForm(year, /^\d{4}$/) || !hasForm(period, /^M(0[1-9]|1[0-3])$/)) throw new Error(`${plain(year)} ${plain(period)} is not a month`);
    if (period === "M13") continue; // the average of the year
    const month = `${year}-${period.slice(1)}`;
    if (Number(year) < fromYear || Number(year) > toYear) throw new Error(`${month} was not asked for`);
    if (found.has(month)) throw new Error(`${month} is in the answer twice`);
    if (value !== "-" && !hasForm(value, /^\d+(\.\d+)?$/)) throw new Error(`${month}: ${plain(value)} is not a number`);
    const noted = hasFootnote(footnotes, value === "-" ? "X" : "P", month);
    if (value === "-") {
      found.set(month, [month, null]);
    } else {
      found.set(month, noted ? [month, Number(value), "p"] : [month, Number(value)]);
      if (month > newest) newest = month;
    }
  }
  if (newest === "") throw new Error("BLS gave no value");

  const points: Point[] = [];
  for (let month = `${fromYear}-01`; month <= newest; month = monthAfter(month)) points.push(found.get(month) ?? [month, null]);
  return points;
}

interface Answer {
  status?: unknown;
  message?: unknown;
  Results?: { series?: { seriesID?: unknown; data?: unknown }[] };
}

/** The rows of the series we asked for: each of them once, and no other. A refusal and an error page come with status 200 too. */
function rowsOf(body: string, seriesIds: string[]): Map<string, unknown[]> {
  let answer: Answer | null;
  try {
    answer = JSON.parse(body);
  } catch {
    throw new Error("BLS sent something that is not JSON");
  }
  const message = answer?.message ?? [];
  const messages: unknown[] = Array.isArray(message) ? message : [message];
  if (answer?.status !== "REQUEST_SUCCEEDED") {
    const says = `BLS refused: ${plain(answer?.status)}: ${plain(messages.join("; "))}`;
    throw answer?.status === "REQUEST_NOT_PROCESSED" ? new NoAnswer(says) : new Error(says); // the first is what it says when the allowance of the day is used up
  }
  for (const text of messages) {
    if (!hasForm(text, NO_FIGURE_YET)) throw new Error(`BLS says: ${plain(text)}`);
  }
  const series = answer.Results?.series;
  const rows = new Map<string, unknown[]>();
  for (const id of seriesIds) {
    const found = Array.isArray(series) ? series.filter((one) => one?.seriesID === id) : [];
    if (found.length !== 1 || !Array.isArray(found[0]?.data)) throw new Error(`BLS did not answer with one series ${id}`);
    rows.set(id, found[0].data);
  }
  if (series?.length !== seriesIds.length) throw new Error("BLS answered with a series we did not ask for");
  return rows;
}

/**
 * Whether a row carries the footnote that fits it: X ("unavailable") beside a dash, P ("preliminary")
 * beside a number. BLS writes `[{}]` for no footnote. Any other one is an error: a person has to read it.
 */
function hasFootnote(footnotes: unknown, code: "X" | "P", month: Month): boolean {
  if (!Array.isArray(footnotes)) throw new Error(`${month}: its footnotes are not a list`);
  const written = footnotes.filter((note) => JSON.stringify(note) !== "{}");
  for (const note of written) {
    if (note?.code !== code) throw new Error(`${month}: footnote ${plain(note?.code)} is not one we know here`);
  }
  return written.length > 0;
}

const hasForm = (text: unknown, form: RegExp): text is string => typeof text === "string" && form.test(text);

/** Text from outside, made fit for an error message: GitHub Actions takes a log line that begins with "::" as a command. */
const plain = (text: unknown): string => String(text).slice(0, 200).replace(/[^A-Za-z0-9 .,:;/-]/g, "?");
