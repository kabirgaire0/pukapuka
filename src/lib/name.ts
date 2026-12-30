// The site's name, and the line under it: here and nowhere else. After a change, draw the pictures for shared links anew
// (share/draw.ts) and cut the Japanese font again (share/cut-font.ts).
import type { Lang } from "./words.ts";
/** For things that float on the water, as on the first page. */
export const NAME: Record<Lang, string> = { en: "Pukapuka", ja: "ぷかぷか" };
export const LINE: Record<Lang, string> = { en: "This month in prices", ja: "今月の物価" };
/** The first page's title: the name with its line. */
export const FULL: Record<Lang, string> = { en: `${NAME.en}: ${LINE.en}`, ja: `${NAME.ja}｜${LINE.ja}` };
