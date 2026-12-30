// On every page: the toggle remembers the choice and takes the page's state along; the notes behind "i" open and close.
import { todayInJapan } from "../lib/coming.ts";
import { $, $$, back, leave, openInfo, store } from "./dom.ts";

const now = todayInJapan();
for (const el of $$("[data-until]")) if (el.dataset.until! <= now) el.textContent = el.dataset.until === now ? el.dataset.today! : "";
for (const link of $$<HTMLAnchorElement>("#lang a")) link.addEventListener("click", (e) => {
  store.set("lang", link.lang);
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  if (link.hasAttribute("aria-current")) { e.preventDefault(); return; }
  link.search = location.search; leave();
});
$("#info .go").addEventListener("click", () => $<HTMLDialogElement>("#info").close());
for (const button of $$("[data-info]")) button.addEventListener("click", () => openInfo());
const scroll = back?.scroll;
if (scroll) requestAnimationFrame(() => scrollTo(0, scroll));
