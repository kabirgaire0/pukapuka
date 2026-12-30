// Does this run send the site out, and where to? Only a person switches it on, with two variables at GitHub (the
// repository's Settings, "Secrets and variables", "Actions", "Variables"). Without them every run ends here, and says so.
//   DEPLOY_TO      nothing: switched off · trial: the trial address, hidden from search engines · final: the site itself
//   SITE_ADDRESS   the site's own address, https://pukapuka.<the account's part>.workers.dev
// No address stands in a file: the account's part of it is the user's to choose, and to change.
import { appendFileSync } from "node:fs";
import { report } from "./report.ts";

/** The project at Cloudflare for each way out: a trial never touches the site itself. */
export const PROJECTS: Record<string, string> = { trial: "pukapuka-trial", final: "pukapuka" };
const ADDRESS = /^https:\/\/pukapuka(\.[a-z0-9-]+\.workers\.dev)$/;

interface Settings { to: string | undefined; address: string | undefined; ref: string | undefined; event: string | undefined }
/** `address` is what the site is built with: a trial gets none, and a build without one asks search engines to stay away. `live` is where it will stand. */
interface Decision { to: string; address: string; live: string; says: string; findings: string[] }

export function decide({ to = "", address = "", ref, event }: Settings): Decision {
  const nothing = (says: string, findings: string[] = []): Decision => ({ to: "", address: "", live: "", says: `${says}: nothing is sent`, findings });
  if (to.trim() === "") return nothing("switched off, DEPLOY_TO is not set");
  if (event === "pull_request" || ref !== "refs/heads/main") return nothing("not a run of main");
  const findings: string[] = [], part = ADDRESS.exec(address)?.[1];
  if (!Object.hasOwn(PROJECTS, to)) findings.push('DEPLOY_TO: must be "trial" or "final", or be deleted');
  if (part === undefined || /\s/.test(address)) findings.push("SITE_ADDRESS: must be https://pukapuka.<your part>.workers.dev, without a slash at the end");
  if (findings.length > 0) return nothing("a setting is wrong", findings);
  const live = `https://${PROJECTS[to]}${part}`;
  return { to, address: to === "final" ? address : "", live, says: `${to}: goes to ${live} if every check passes`, findings };
}

if (import.meta.main) {
  const { DEPLOY_TO, SITE_ADDRESS, GITHUB_REF, GITHUB_EVENT_NAME, GITHUB_OUTPUT } = process.env;
  const { to, address, live, says, findings } = decide({ to: DEPLOY_TO, address: SITE_ADDRESS, ref: GITHUB_REF, event: GITHUB_EVENT_NAME });
  console.log(`deploy: ${says}`);
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `to=${to}\naddress=${address}\nlive=${live}\n`);
  if (findings.length > 0) report("deploy-gate", findings, 2, "settings");
}
