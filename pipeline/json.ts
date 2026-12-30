/**
 * The text of a data file: two-space indent, a final newline, and a list that holds only single
 * values on one line. A point is such a list, so a data commit shows one line for each changed month.
 */
export function toText(value: unknown): string {
  // JSON text holds no raw line break inside a string, so these patterns touch only the layout.
  const text = JSON.stringify(value, null, 2).replace(/\[\n\s+([^[\]{}]*?)\n\s+\]/g, (_, inner: string) => `[${inner.replace(/,\n\s+/g, ", ")}]`);
  return `${text}\n`;
}
