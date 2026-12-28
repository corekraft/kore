import { LOCAL_ENVIRONMENT } from "./clearance.js";
import {
  ACTIVATION_RECORDS,
  parseActivationRecords,
} from "./activation-records.js";
import { readManifest, type FlagKind, type ManifestEntry } from "./manifest.js";
import { FlagError, readOverlay } from "./overlay.js";
import type { FileSystem } from "../runtime/index.js";

export const MEASUREMENT_PROOF = "measurement";
export const MEASUREMENT_FLAG = "flag-activate-measurement";

const MEASURED_KINDS: readonly FlagKind[] = [
  "harness",
  "feature",
  "environment",
];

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
    entry !== undefined &&
    MEASURED_KINDS.includes(entry.kind) &&
    overlay.environment === LOCAL_ENVIRONMENT &&
    overlay.production !== true
  );
}

async function manifestEntries(
  fs: FileSystem,
  base: string,
): Promise<ManifestEntry[]> {
  return await readManifest(fs, base).catch((cause: unknown) => {
    if (cause instanceof FlagError) {
      return [];
    }
    throw cause;
  });
}

export async function measuringRule(
  fs: FileSystem,
  base: string,
): Promise<(flag: string, overlay: MeasuredOverlay) => boolean> {
  const entries = await manifestEntries(fs, base);
  return (flag, overlay) =>
    measuresInLocal(
      entries.find((entry) => entry.name === flag),
      overlay,
    );
}

async function switchOn(fs: FileSystem, base: string): Promise<boolean> {
  return await measurementAccepted(fs, base).catch((cause: unknown) => {
    if (cause instanceof FlagError) {
      return false;
    }
    throw cause;
  });
}

async function measuredInLocal(
  fs: FileSystem,
  base: string,
): Promise<Set<string>> {
  const path = `${base}/${ACTIVATION_RECORDS}`;
  const text = (await fs.exists(path)) ? await fs.readFile(path) : null;
  try {
    return new Set(
      parseActivationRecords(text)
        .filter(
          (record) =>
            record.environment === LOCAL_ENVIRONMENT &&
            record.proof === MEASUREMENT_PROOF,
        )
        .map((record) => record.flag),
    );
  } catch (cause) {
    if (cause instanceof FlagError) {
      return new Set();
    }
    throw cause;
  }
}

export async function proofMeasuringRule(
  fs: FileSystem,
  base: string,
): Promise<(flag: string, overlay: MeasuredOverlay) => boolean> {
  const entries = await manifestEntries(fs, base);
  const switched = await switchOn(fs, base);
  const recorded = await measuredInLocal(fs, base);
  return (flag, overlay) => {
    const entry = entries.find((candidate) => candidate.name === flag);
    if (entry?.kind === "harness") {
      return measuresInLocal(entry, overlay);
    }
    return switched && recorded.has(flag) && measuresInLocal(entry, overlay);
  };
}
