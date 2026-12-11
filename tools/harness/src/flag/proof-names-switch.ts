import type { FileSystem } from "../runtime/index.js";
import { LOCAL_ENVIRONMENT } from "./clearance.js";
import type { OutcomeEnvironment } from "./environment-names.js";
import { outcomeEnvironments } from "./outcome-environments.js";
import { FlagError, readOverlay, type Overlay } from "./overlay.js";
import { readOverlays } from "./read-overlays.js";

const KUBE_CONTEXT_FLAG = "flag-proof-kube-context";

async function kubeContextCounts(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  try {
    const local = await readOverlay(fs, root, LOCAL_ENVIRONMENT);
    return local.features[KUBE_CONTEXT_FLAG] === true;
  } catch (error) {
    if (error instanceof FlagError) {
      return false;
    }
    throw error;
  }
}

export async function proofEnvironments(
  fs: FileSystem,
  root: string,
  overlay: Overlay,
  overlays?: readonly Overlay[],
): Promise<OutcomeEnvironment> {
  if (!(await kubeContextCounts(fs, root))) {
    return overlay.environment;
  }
  return outcomeEnvironments(
    overlay,
    overlays ?? (await readOverlays(fs, root)),
  );
}
