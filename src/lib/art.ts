// Pictures drawn for this site. 64 x 64, flat, two or three colours each.
import { h, parse, type Attrs, type El } from "./nodes.ts";

export const INK = "#17104A";
const I = INK, W = "#fff";
const ART: Record<string, string> = {
  eggs: `<path d="M8 34h48l-5 18H13z" fill="#8D7BE0"/><g fill="#FFEBD3"><ellipse cx="18" cy="30" rx="8" ry="11"/><ellipse cx="46" cy="30" rx="8" ry="11"/></g><ellipse cx="32" cy="28" rx="9" ry="12" fill="#F6C99B"/><path d="M8 34h48l-1.500 6H9.500z" fill="#6A56CC"/>`,
  milk: `<path d="M18 22l7-12h14l7 12v34H18z" fill="#DDF0FF"/><path d="M18 22l7-12h14l7 12z" fill="#7CC8FF"/><path d="M18 38c7-6 9 5 15 1s8-4 13 0v17H18z" fill="#2F9BE8"/><rect x="24" y="6" width="16" height="6" fill="${I}"/>`,
  bread: `<path d="M10 24c-5-14 12-16 22-16s27 2 22 16l-3 3v27H13V27z" fill="#C4702B"/><path d="M15 24c-4-10 9-11 17-11s21 1 17 11l-3 3v22H18V27z" fill="#FFE0A8"/>`,
  petrol: `<rect x="12" y="10" width="26" height="44" rx="3" fill="#12A67C"/><rect x="17" y="16" width="16" height="12" fill="${W}"/><path d="M38 28h6v18a4 4 0 0 0 8 0V24l-8-9" fill="none" stroke="${I}" stroke-width="4"/><rect x="8" y="52" width="34" height="5" fill="${I}"/>`,
  rice: `<path d="M16 16h32l5 38H11z" fill="#CDEBDB"/><path d="M18 8h28l-3 9H21z" fill="#12A67C"/><path d="M32 26c9 6 9 18 0 22-9-4-9-16 0-22z" fill="#12A67C"/>`,
  chicken: `<path d="M34 10c17 0 23 17 13 28-6 7-14 6-18 4l-7 8c1 5-6 8-8 3-5-1-4-8 1-8l7-8c-4-10-2-27 12-27z" fill="#E88B3A"/><path d="M38 17c7 1 9 7 7 12" fill="none" stroke="${W}" stroke-width="4" stroke-linecap="round"/>`,
  beef: `<path d="M10 30c0-14 14-20 28-18s20 14 14 26-18 16-30 12S10 40 10 30z" fill="#FFD9D9"/><path d="M16 30c0-10 11-14 21-13s14 10 10 18-13 11-21 9-10-7-10-14z" fill="#C2263B"/><circle cx="27" cy="29" r="5" fill="#FFD9D9"/>`,
  pork: `<path d="M8 32c2-14 16-22 30-20s20 14 16 24-14 16-24 14-8-6-14-8-9-4-8-10z" fill="#FFD3DC"/><path d="M14 32c2-10 14-16 24-14s14 10 11 17-10 11-18 9-6-5-11-7-7-2-6-5z" fill="#FF8FA6"/>`,
  potatoes: `<ellipse cx="25" cy="38" rx="17" ry="14" fill="#C98B4A"/><ellipse cx="42" cy="28" rx="15" ry="13" fill="#E3AE6B"/><g fill="${I}"><circle cx="20" cy="35" r="1.800"/><circle cx="28" cy="42" r="1.800"/><circle cx="40" cy="24" r="1.800"/><circle cx="47" cy="32" r="1.800"/></g>`,
  tomatoes: `<circle cx="32" cy="36" r="21" fill="#F0452E"/><path d="M32 22l-12-6 10 1 2-10 3 10 10-1z" fill="#12A67C"/>`,
  bananas: `<path d="M14 12c-2 26 14 42 40 38-4-5-26-8-32-38z" fill="#FFC21A"/><path d="M22 12c2 20 16 32 32 38 2-4-22-14-24-40z" fill="#E5A400"/><path d="M13 7h15v7H13z" fill="${I}"/>`,
  coffee: `<path d="M12 22h34v20a12 12 0 0 1-12 12H24a12 12 0 0 1-12-12z" fill="#8CCBFF"/><path d="M46 27h5a7 7 0 0 1 0 14h-5" fill="none" stroke="#8CCBFF" stroke-width="5"/><ellipse cx="29" cy="23" rx="17" ry="4" fill="#6B3A1E"/><path d="M24 15c-3-4 3-5 0-10M34 15c-3-4 3-5 0-10" stroke="${I}" stroke-width="3" fill="none"/>`,
  sugar: `<path d="M14 14h36v42H14z" fill="#FFB3D1"/><path d="M14 14h36l-4-7H18z" fill="${I}"/><rect x="23" y="27" width="18" height="18" fill="${W}"/>`,
  butter: `<path d="M8 28l12-10h36L46 28z" fill="#FFF0A6"/><path d="M8 28h38v20H8z" fill="#FFD84A"/><path d="M46 28l10-10v20L46 48z" fill="#E5A400"/><rect x="24" y="28" width="22" height="20" fill="#7CC8FF"/>`,
  cheese: `<path d="M8 34L42 12c8 2 14 10 14 22z" fill="#FFE27A"/><path d="M8 34h48v18H8z" fill="#FFC21A"/><circle cx="22" cy="43" r="4" fill="#D99400"/><circle cx="42" cy="42" r="5" fill="#D99400"/>`,
  electricity: `<path d="M32 6a19 19 0 0 1 10 35v7H22v-7A19 19 0 0 1 32 6z" fill="#FFD84A"/><path d="M34 14L24 29h8l-2 11 11-16h-8z" fill="${I}"/><rect x="23" y="49" width="18" height="8" fill="${I}"/>`,
  gas: `<path d="M34 6c2 12 17 17 17 33a19 19 0 0 1-38 0c0-9 6-13 8-20 5 3 6 6 7 9 5-6 7-12 6-22z" fill="#2F9BE8"/><path d="M33 32c1 6 8 8 8 15a9 9 0 0 1-18 0c0-6 7-8 10-15z" fill="${W}"/>`,
  beer: `<rect x="12" y="20" width="30" height="36" rx="3" fill="#FFC21A"/><path d="M42 28h7a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5h-7" fill="none" stroke="#DAD3FF" stroke-width="5"/><path d="M9 22c-2-8 7-11 11-7 4-6 13-5 14 0 8-3 12 6 8 10z" fill="#DAD3FF"/>`,
  pasta: `<path d="M18 8h28v48H18z" fill="#2F9BE8"/><path d="M24 14h16v24H24z" fill="${I}"/><path d="M27 14v24M32 14v24M37 14v24" stroke="#FFD84A" stroke-width="3"/>`,
  chips: `<path d="M14 8h36l-3 24 3 24H14l3-24z" fill="#F0452E"/><path d="M14 8h36l-1 6H15zM15 50h34l1 6H14z" fill="#FFD84A"/><ellipse cx="32" cy="32" rx="11" ry="8" fill="#FFD84A" transform="rotate(-18 32 32)"/>`,
  yen: `<circle cx="32" cy="32" r="28" fill="#FFC21A"/><circle cx="32" cy="32" r="22" fill="#FFE27A"/><path d="M21 17l11 15 11-15M32 32v17M22 34h20M22 41h20" stroke="${I}" stroke-width="5" fill="none"/>`,
  dollar: `<circle cx="32" cy="32" r="28" fill="#0B8F6A"/><circle cx="32" cy="32" r="22" fill="#BFF0DC"/><path d="M41 23c-3-5-17-5-17 3 0 9 17 4 17 13 0 8-15 8-18 2M32 13v38" stroke="${I}" stroke-width="5" fill="none"/>`,
  house: `<path d="M10 30h44v26H10z" fill="#FFE3C2"/><path d="M4 32L32 8l28 24z" fill="#E0214F"/><rect x="26" y="38" width="12" height="18" fill="${I}"/>`,
  piggy: `<ellipse cx="32" cy="34" rx="22" ry="17" fill="#FF8FA6"/><path d="M20 46h8v11h-8zM38 46h8v11h-8zM50 28h9v12h-9z" fill="#FF8FA6"/><path d="M38 20l10-8v14z" fill="#E8627F"/><rect x="25" y="19" width="13" height="4" fill="${I}"/><circle cx="46" cy="31" r="2.500" fill="${I}"/>`,
  flour: `<path d="M14 12h36v44H14z" fill="#FFE3C2"/><path d="M14 12h36v9H14z" fill="#E88B3A"/><path d="M32 28v20M32 34l-6-5M32 34l6-5M32 41l-6-5M32 41l6-5" stroke="#E88B3A" stroke-width="3" fill="none"/>`,
};
// A thing drawn under another name.
const AS: Record<string, string> = { bacon: "pork", spaghetti: "pasta" };
const DRAWN = Object.fromEntries(Object.entries(ART).map(([name, drawing]) => [name, parse(drawing)]));

/** The picture of a thing. One without a drawing stops the build: draw it first. */
export function pic(id: string, attrs: Attrs = {}): El {
  const drawing = DRAWN[AS[id] ?? id];
  if (!drawing) throw new Error(`art: no picture for ${id}`);
  return h("svg", { viewBox: "0 0 64 64", "aria-hidden": "true", ...attrs }, ...drawing);
}
const CART = parse(`<path d="M96 58h12l14 56h58" fill="none" stroke="${I}" stroke-width="5" stroke-linejoin="round"/><path d="M110 68h82l-10 36h-63z" fill="${I}" fill-opacity=".2" stroke="${I}" stroke-width="5" stroke-linejoin="round"/><g fill="${I}"><circle cx="128" cy="128" r="9"/><circle cx="172" cy="128" r="9"/></g><g fill="#fff"><circle cx="128" cy="128" r="3"/><circle cx="172" cy="128" r="3"/></g>`);
/** A trolley for the visitor's basket. */
export const trolley = (attrs: Attrs = {}): El => h("svg", { class: "cart", viewBox: "90 50 110 92", "aria-hidden": "true", ...attrs }, ...CART);
