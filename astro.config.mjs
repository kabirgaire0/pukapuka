import { readFileSync, writeFileSync } from "node:fs";
import { defineConfig } from "astro/config";
import { SITE_ADDRESS, headersFor } from "./src/lib/site.ts";
import { load } from "./src/lib/load.ts";

let address;
/** Once the site has an address, its headers no longer keep search engines out. */
const headers = {
  name: "headers",
  hooks: {
    "astro:config:done": ({ config }) => { address = config.site; },
    "astro:build:done": ({ dir }) => { const file = new URL("_headers", dir); writeFileSync(file, headersFor(readFileSync(file, "utf8"), address)); },
  },
};

/** The figures for the scripts, as a file of our own: the header policy lets a page neither fetch nor hold them inline. */
const figures = {
  name: "figures",
  resolveId: (id) => (id === "virtual:site" ? "\0site" : undefined),
  load: (id) => (id === "\0site" ? `export default JSON.parse(${JSON.stringify(JSON.stringify(load().site))});` : undefined),
};

export default defineConfig({
  site: SITE_ADDRESS || undefined,
  output: "static",
  trailingSlash: "always",
  integrations: [headers],
  build: { inlineStylesheets: "never" }, // styles stay in files: the header policy allows no inline style
  vite: { plugins: [figures], build: { assetsInlineLimit: 0 } }, // and so do scripts, however small
});
