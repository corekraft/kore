import type { FileSystem } from "../runtime/index.js";
import { environments, readOverlay, type Overlay } from "./overlay.js";

export async function readOverlays(
  fs: FileSystem,
  root: string,
): Promise<Overlay[]> {
  const overlays: Overlay[] = [];
  for (const name of await environments(fs, root)) {
    overlays.push(await readOverlay(fs, root, name));
  }
  return overlays;
}
