// Sums on points. Published values stay as they are; everything here is computed from them.
import type { Month, Point } from "./contract.ts";

const MONTHS_OF_2019: Month[] = Array.from({ length: 12 }, (_, i) => `2019-${String(i + 1).padStart(2, "0")}`);

/** The value a list of points holds for a month, or null when it holds none. */
export function valueAt(points: Point[], month: Month): number | null {
  const point = points.find(([m]) => m === month);
  return point ? point[1] : null;
}

/** The base of every "since 2019": the mean of the twelve months of 2019. */
export function mean2019(points: Point[]): number {
  let sum = 0;
  for (const month of MONTHS_OF_2019) {
    const value = valueAt(points, month);
    if (value === null) throw new Error(`the mean of 2019 needs all twelve months; ${month} has no value`);
    sum += value;
  }
  return sum / 12;
}

/** The change of a month's value against the mean of 2019, in per cent, not rounded. The tests compare recorded answers with it. */
export function changeSince2019(points: Point[], month: Month): number | null {
  const base = mean2019(points);
  const value = valueAt(points, month);
  return value === null ? null : ((value - base) / base) * 100;
}

/** The newest month that has a value. */
export function lastMonth(points: Point[]): Month {
  const newest = points.findLast(([, value]) => value !== null);
  if (newest === undefined) throw new Error("these points hold no month with a value");
  return newest[0];
}

export function monthAfter(month: Month): Month {
  const [year, number] = [Number(month.slice(0, 4)), Number(month.slice(5))];
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, "0")}`;
}
