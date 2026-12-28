import { LOCAL_ENVIRONMENT } from "./clearance.js";
import {
  ACTIVATION_RECORDS,
  MEASUREMENT_PROOF,
  parseActivationRecords,
} from "./activation-records.js";
import { readManifest, type FlagKind, type ManifestEntry } from "./manifest.js";
import { FlagError, readOverlay } from "./overlay.js";
import type { FileSystem } from "../runtime/index.js";

export { MEASUREMENT_PROOF };
export const MEASUREMENT_FLAG = "flag-activate-measurement";

const MEASURED_KINDS: readonly FlagKind[] = [
  "harness",
  "feature",
  "environment",
];

async function readLocalSwitch(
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
  return await readLocalSwitch(fs, base, MEASUREMENT_FLAG).catch(
    (cause: unknown) => {
      if (cause instanceof FlagError) {
        return false;
      }
      throw cause;
    },
  );
}

async function measuredInLocal(
  fs: FileSystem,
  base: string,
): Promise<Set<string>> {
  const path = `${base}/${ACTIVATION_RECORDS}`;
  const text = (await fs.exists(path)) ? await fs.readFile(path) : null;
  const lastProof = new Map<string, string>();
  for (const record of parseActivationRecords(text)) {
    if (record.environment === LOCAL_ENVIRONMENT) {
      lastProof.set(record.flag, record.proof);
    }
  }
  return new Set(
    [...lastProof]
      .filter(([, proof]) => proof === MEASUREMENT_PROOF)
      .map(([flag]) => flag),
  );
}

export async function proofMeasuringRule(
  fs: FileSystem,
  base: string,
): Promise<(flag: string, overlay: MeasuredOverlay) => boolean> {
  const entries = await manifestEntries(fs, base);
  const switched = await switchOn(fs, base);
  const recorded = switched
    ? await measuredInLocal(fs, base)
    : new Set<string>();
  return (flag, overlay) => {
    const entry = entries.find((candidate) => candidate.name === flag);
    if (entry?.kind === "harness") {
      return measuresInLocal(entry, overlay);
    }
    return switched && recorded.has(flag) && measuresInLocal(entry, overlay);
  };
}
