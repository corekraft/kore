import type { FileSystem } from "../runtime/index.js";
import { environments, readOverlay } from "./overlay.js";

export const LOCAL_ENVIRONMENT = "local";
export const NONPROD_CLEARS_PROD_FLAG = "nonprod-clears-prod";
export const NONPROD_ENVIRONMENTS: readonly string[] = [
  "nonprod",
  "kore-nonprod",
];

export async function clearanceAccepted(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  return (await environments(fs, root)).includes(LOCAL_ENVIRONMENT);
}

export async function nonprodClearanceAccepted(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await clearanceAccepted(fs, root))) {
    return false;
  }
  const local = await readOverlay(fs, root, LOCAL_ENVIRONMENT);
  return local.features[NONPROD_CLEARS_PROD_FLAG] === true;
}
