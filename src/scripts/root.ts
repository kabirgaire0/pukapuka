// The root sends a visitor on: to the language chosen before, else the first of ours the browser asks for, else English.
import { LANGS } from "../lib/words.ts";
import { store } from "./dom.ts";

const ours = (lang: unknown) => LANGS.find((l) => l === lang);
const asked = (navigator.languages ?? [navigator.language]).map((l) => ours(l.slice(0, 2).toLowerCase())).find(Boolean);
location.replace(`/${ours(store.get("lang")) ?? asked ?? "en"}/`);
