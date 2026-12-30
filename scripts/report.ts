// What the checks in this folder share.

export const isMap = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** How each check ends: its list on stderr and exit code 1, or one line that says how much it read. */
export function report(check: string, findings: string[], read: number, what: string): void {
  if (findings.length === 0) {
    console.log(`${check}: ${read} ${what}, nothing found`);
    return;
  }
  for (const finding of findings) console.error(`${check}: ${finding}`);
  process.exitCode = 1;
}
