// The choice of tools on the page Tools: a card for each that is on.
import { pic } from "../lib/art.ts";
import { h, type Child, type El } from "../lib/nodes.ts";
import { TOOLS } from "./list.ts";
import { addressOf, kindPic } from "./page.ts";
import type { Lang } from "./say.ts";
import { banknote, tile } from "./takehome.ts";
import { tiles, type Figures, type ToolId } from "./tools.ts";

const LOOK: Record<ToolId, [band: string, picture: () => El]> = { inflation: ["yellow", () => kindPic("transport")], savings: ["violet", () => pic("piggy")], invest: ["green", () => pic("yen")], loan: ["dark", () => pic("house")], takehome: ["red", banknote] };
export const cards = (lang: Lang, fig: Figures): Child => h("div", { class: "t-four" }, [tile(lang), ...tiles(lang, fig)].filter(({ id }) => TOOLS.includes(id)).map(({ id, lead, figure, title, text }) =>
  h("a", { class: LOOK[id][0], href: addressOf(lang, id) }, h("span", { class: "t-eg" }, lead), h("strong", {}, figure), h("h2", {}, title), h("p", {}, text), LOOK[id][1]())));
