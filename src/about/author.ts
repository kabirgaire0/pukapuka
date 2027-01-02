// What only the author can give. While one of the three is empty, "How this was built" says nothing of the author or of
// who did what, and scripts/check-release.ts lets nothing out.
// `approved` is the day on which the author said yes to the words of these parts (how-built.ts). It is entered on the
// author's own words only, never on a session's judgement; whoever changes those words afterwards empties it again.
// The values may hold any character: the page shows them in the reader's own font (class "own"), and share/cut-font.ts
// passes over them. A contact that begins with https:// becomes a link. scripts/scan-tree.ts refuses an email address.
import type { Lang } from "../lib/words.ts";

export interface Author {
  name: Record<Lang, string>;
  contact: string;
  /** YYYY-MM-DD */
  approved: string;
}
export const AUTHOR: Author = {
  name: { en: "Kabir Gaire", ja: "Kabir Gaire" },
  contact: "https://kabirgaire0.github.io",
  approved: "2027-01-02",
};

/** All three are there. A gap such as "[name]" is not a value. */
export const isReady = ({ name, contact, approved }: Author): boolean =>
  [name.en, name.ja, contact].every((value) => value.trim() !== "" && !/[[\]]/.test(value)) && /^20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(approved);
