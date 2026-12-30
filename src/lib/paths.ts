import { LANGS } from "./words.ts";
/** Every page under [lang] exists in both languages. */
export const inBoth = () => LANGS.map((lang) => ({ params: { lang }, props: { lang } }));
