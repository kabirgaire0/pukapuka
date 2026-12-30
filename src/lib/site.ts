/** The site's full address, such as "https://example.com": what search engines and shared links need. It stands in no
    file, because it holds a part of the account's name: it is a setting at GitHub, which scripts/deploy-gate.ts hands to
    the build. Without it the tags that need an address are left out, search engines are asked to stay away, and
    scripts/check-release.ts lets nothing out. */
export const SITE_ADDRESS = process.env.SITE_ADDRESS ?? "";

const HIDE = "  X-Robots-Tag: noindex, nofollow\n";
/** The headers the built site is sent with. public/_headers hides the site; with an address the build takes that line
    out, and hides only the host's own second address. The rule is the host's own example:
    https://developers.cloudflare.com/workers/static-assets/headers/ */
export function headersFor(text: string, address: string | undefined): string {
  if (address === undefined) return text;
  const open = text.replace(HIDE, "");
  if (open === text || /x-robots-tag/i.test(open)) throw new Error("public/_headers: expected one X-Robots-Tag, for every path");
  return new URL(address).hostname.endsWith(".workers.dev") ? open : `${open}\nhttps://:version.:subdomain.workers.dev/*\n  X-Robots-Tag: noindex\n`;
}
