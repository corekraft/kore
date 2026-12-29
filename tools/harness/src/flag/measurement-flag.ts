import { LOCAL_ENVIRONMENT } from "./clearance.js";
import { readOverlay } from "./overlay.js";
import type { FileSystem } from "../runtime/index.js";

export const MEASUREMENT_FLAG = "flag-activate-measurement";

export async function readLocalSwitch(
  fs: FileSystem,
  root: string,
  name: string,
): Promise<boolean> {
  const local = await readOverlay(fs, root, LOCAL_ENVIRONMENT);
  return local.features[name] === true;
}

export async function measurementAccepted(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  return await readLocalSwitch(fs, root, MEASUREMENT_FLAG);
}
