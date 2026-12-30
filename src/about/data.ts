// What the two pages need of data/ beside what lib/load.ts reads. Runs at build only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { RegistryFile, RegistryRow } from "../../pipeline/contract.ts";
export const readRegistry = (): RegistryRow[] => (JSON.parse(readFileSync(join(process.env.DATA_DIR ?? "data", "registry.json"), "utf8")) as RegistryFile).series;
