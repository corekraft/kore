import { LOCAL_ENVIRONMENT } from "./clearance.js";
import { readManifest, type ManifestEntry } from "./manifest.js";
import { FlagError, readOverlay } from "./overlay.js";
import type { FileSystem } from "../runtime/index.js";

export const MEASUREMENT_PROOF = "measurement";
export const MEASUREMENT_FLAG = "flag-activate-measurement";

export async function measurementAccepted(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  const local = await readOverlay(fs, root, LOCAL_ENVIRONMENT);
  return local.features[MEASUREMENT_FLAG] === true;
}

interface MeasuredOverlay {
  environment: string;
  production?: boolean;
}

export function measuresInLocal(
  entry: Pick<ManifestEntry, "kind"> | undefined,
  overlay: MeasuredOverlay,
): boolean {
  return (
    entry?.kind === "harness" &&
    overlay.environment === LOCAL_ENVIRONMENT &&
    overlay.production !== true
  );
}

export async function measuringRule(
  fs: FileSystem,
  base: string,
): Promise<(flag: string, overlay: MeasuredOverlay) => boolean> {
  const entries = await readManifest(fs, base).catch((cause: unknown) => {
    if (cause instanceof FlagError) {
      return [];
    }
    throw cause;
  });
  return (flag, overlay) =>
    measuresInLocal(
      entries.find((entry) => entry.name === flag),
      overlay,
    );
}
