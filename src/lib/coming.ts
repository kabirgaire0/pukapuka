// The day of the next prices is said until it has passed, by Japan's calendar: at the build, and again in the browser,
// where a page may be older than its last build.
export const todayInJapan = (): string => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
export const coming = <T extends { date: string }>(next: T | null, today = todayInJapan()): T | null => (next && next.date >= today ? next : null);
