import { $, $$ } from "./dom.ts";

const strip = $(".old"), here = $$("a", strip).find((a) => a.hasAttribute("aria-current"));
if (here) strip.scrollLeft = here.offsetLeft - 200;
addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || $<HTMLDialogElement>("#info").open) return;
  const side = e.key === "ArrowLeft" ? ".prev" : e.key === "ArrowRight" ? ".nxt" : null, link = side ? $<HTMLAnchorElement>(side) : null;
  if (link?.href) location.href = link.href;
});
