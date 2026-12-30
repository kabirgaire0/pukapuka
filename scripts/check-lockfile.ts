// Every package comes from npm's registry under its own name and version, with a sha512 checksum,
// and none may bring an install script that nobody has looked at.
import { readFileSync } from "node:fs";
import { isMap, report } from "./report.ts";

const REGISTRY = "https://registry.npmjs.org/";
/** Packages that npm marks as having an install script, one version each: a new version is a new question. */
const LOOKED_AT = new Map([["fsevents@2.3.3", "optional, for macOS only; the package holds no script of its own (note SA1)"]]);

function packagesIn(text: string): [key: string, entry: unknown][] {
  let lock: unknown;
  try {
    lock = JSON.parse(text);
  } catch {
    lock = null;
  }
  const packages = isMap(lock) && lock.lockfileVersion === 3 && isMap(lock.packages) ? lock.packages : {};
  return Object.entries(packages).filter(([key]) => key !== ""); // "" is this project itself
}

export function checkLockfile(text: string): string[] {
  const packages = packagesIn(text);
  if (packages.length === 0) return ["holds no package, or is not a lockfile of version 3"];
  return packages.flatMap(([key, entry]) => {
    const name = key.split("node_modules/").at(-1) ?? "";
    const { version, resolved, integrity, hasInstallScript } = isMap(entry) ? entry : {};
    const out: string[] = [];
    if (typeof resolved !== "string" || !resolved.startsWith(REGISTRY)) out.push(`${key}: does not come from npm's registry`);
    else if (resolved !== `${REGISTRY}${name}/-/${name.split("/").at(-1)}-${version}.tgz`) out.push(`${key}: its address names another package or version`);
    if (typeof integrity !== "string" || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) out.push(`${key}: has no sha512 integrity`);
    if (hasInstallScript !== undefined && !LOOKED_AT.has(`${name}@${version}`)) out.push(`${key}: has an install script nobody has looked at`);
    return out;
  });
}

if (import.meta.main) {
  const text = readFileSync("package-lock.json", "utf8");
  report("check-lockfile", checkLockfile(text), packagesIn(text).length, "packages");
}
