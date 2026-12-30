// What a page is made of, as plain values: the build writes them as HTML (components/Draw.astro) and the browser as
// elements (scripts/dom.ts), so both use the same functions. Text stays text in both; nothing here is markup.
export type Attrs = Record<string, string | number | undefined>;
export interface El { tag: string; attrs: Attrs; kids: Child[] }
export type Child = El | string | number | null | false | undefined | Child[];

export const h = (tag: string, attrs: Attrs = {}, ...kids: Child[]): El => ({ tag, attrs, kids });

/** The parts in order, without the empty ones. */
export const flat = (child: Child): (El | string)[] =>
  Array.isArray(child) ? child.flatMap(flat) : child === null || child === undefined || child === false || child === "" ? [] : [typeof child === "number" ? String(child) : child];

/** What a reader would read, for titles and descriptions. */
export const textOf = (child: Child): string => flat(child).map((part) => (typeof part === "string" ? part : textOf(part.kids))).join("");

/** Our own drawings, written as SVG in lib/art.ts, as values. Reads elements and quoted attributes, and no more. */
export function parse(drawing: string): El[] {
  const top = h("g"), open = [top];
  for (const [, end, tag, attrs, alone] of drawing.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    if (end) { open.pop(); continue; }
    const el = h(tag!, Object.fromEntries([...attrs!.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])));
    open.at(-1)!.kids.push(el);
    if (!alone) open.push(el);
  }
  return top.kids as El[];
}
