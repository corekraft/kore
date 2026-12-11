import type { FileSystem } from "../runtime/index.js";
import type { OutcomeEnvironment } from "./environment-names.js";
import { outcomeEnvironments } from "./outcome-environments.js";
import type { Overlay } from "./overlay.js";
import { readOverlays } from "./read-overlays.js";

export async function proofEnvironments(
  fs: FileSystem,
  root: string,
  overlay: Overlay,
  overlays?: readonly Overlay[],
): Promise<OutcomeEnvironment> {
  return outcomeEnvironments(
    overlay,
    overlays ?? (await readOverlays(fs, root)),
  );
}
