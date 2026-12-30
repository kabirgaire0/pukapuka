// Draws the pictures for shared links, public/share-en.png and public/share-ja.png: the name and the sky of the first
// page, without a figure, for a shared picture stays where it is while prices move. By hand, in the folder app/, after a
// change to this file, to picture.css or to the drawings:
//
//     node share/draw.ts
//
// The program uses the installed Chrome and the site's own fonts, and stops when a letter would come from another one.
// No daily job does this. A new picture has a new checksum, and scripts/scan-tree.ts asks for it.
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { INK, pic } from "../src/lib/art.ts";
import { LINE, NAME } from "../src/lib/name.ts";
import { flat, h, parse, type Child } from "../src/lib/nodes.ts";
import { launch, serve } from "../tests/browser/browser.ts";

const FONTS = ["Archivo", "Noto Sans JP"];
/** Things over and under the water: the middle of each, and the colour of its balloon. */
const THINGS: [id: string, x: number, y: number, balloon?: string][] = [["tomatoes", 90, 545], ["potatoes", 235, 500], ["milk", 385, 470], ["eggs", 580, 380, "#FFC21A"], ["bread", 725, 345, "#6B3FD4"], ["bacon", 865, 285, "#08805E"], ["electricity", 990, 235, "#FFC21A"], ["beef", 1115, 190, "#E0214F"]];
const text = (child: Child): string => flat(child).map((part) => (typeof part === "string" ? part : `<${part.tag}${Object.entries(part.attrs).map(([name, value]) => ` ${name}="${value}"`).join("")}>${text(part.kids)}</${part.tag}>`)).join("");
const sky = h("svg", { viewBox: "0 0 1200 630" }, parse(`<path d="M0 455q75-24 150 0t150 0 150 0 150 0 150 0 150 0 150 0 150 0V630H0z" fill="#5DB4F5"/>`),
  THINGS.map(([id, x, y, balloon]) => [balloon && h("g", { transform: `translate(${x - 34} ${y - 150}) scale(1.7)` }, h("path", { d: "M20 2c12 0 18 9 18 19S28 43 20 46C12 43 2 31 2 21S8 2 20 2z", fill: balloon }), h("path", { d: "M20 46v28", stroke: INK, "stroke-width": 2 })), pic(id, { x: x - 52, y: y - 52, width: 104, height: 104 })]));

const folder = mkdtempSync(join(tmpdir(), "share-"));
cpSync("public", join(folder, "public"), { recursive: true }); mkdirSync(join(folder, "share")); cpSync("share/picture.css", join(folder, "share/picture.css"));
for (const lang of ["en", "ja"] as const) writeFileSync(join(folder, `share/${lang}.html`), `<!doctype html><html lang="${lang}"><head><meta charset="utf-8" /><title>${lang}</title><link rel="icon" href="/public/favicon.svg" /><link rel="stylesheet" href="picture.css" /></head><body>${text(sky)}<h1><span>${NAME[lang]}</span><span>${LINE[lang]}</span></h1></body></html>`);
const site = await serve(folder, "public/_headers"), chrome = await launch();
try {
  for (const lang of ["en", "ja"]) {
    const page = await chrome.open(`${site.origin}/share/${lang}.html`, { width: 1200, height: 630 });
    await page.evaluate("document.fonts.ready.then(() => document.fonts.size)");
    if (page.messages.length > 0) throw new Error(page.messages.join("\n"));

    await page.send("DOM.enable"); await page.send("CSS.enable");
    const { root } = await page.send("DOM.getDocument"), { nodeIds } = await page.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "h1 span" });
    let letters = 0;
    for (const nodeId of nodeIds) for (const { familyName, isCustomFont, glyphCount } of (await page.send("CSS.getPlatformFontsForNode", { nodeId })).fonts) {
      if (!isCustomFont || !FONTS.some((name) => familyName.startsWith(name))) throw new Error(`share: ${glyphCount} letters of ${lang}.html come from ${familyName}`);
      letters += glyphCount;
      console.log(`${lang}: ${glyphCount} letters in ${familyName}`);
    }
    const wanted = await page.evaluate(`[...document.querySelectorAll("h1 span")].map((e) => e.textContent.length).reduce((a, b) => a + b)`);
    console.log(`${lang}: ${letters} drawn of ${wanted}`);

    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(`public/share-${lang}.png`, Buffer.from(data, "base64"));
    await page.close();
  }
} finally { await chrome.close(); site.close(); rmSync(folder, { recursive: true, force: true }); }
