import { environments, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export const MARKER_AUTHORS_FLAG = "marker-known-authors";

const ENVIRONMENT = "local";

export async function markerAuthorsOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[MARKER_AUTHORS_FLAG] === true;
}
