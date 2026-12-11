import type { FileSystem } from "../runtime/index.js";
import { environments } from "./overlay.js";

export const LOCAL_ENVIRONMENT = "local";

export async function clearanceAccepted(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  return (await environments(fs, root)).includes(LOCAL_ENVIRONMENT);
}
