import type { ChangedFile } from "./diff.js";
import type { BaseOverlay, FlagChange } from "./hints.js";
import { readsFlag, type FlagConstant } from "./hints-reads.js";
import { prereqSplit } from "./hints-prereq.js";
import {
  editsOverlay,
  overlaysReadable,
  type OverlayEditReading,
} from "./hints-feature.js";
import { ACTIVATION_RECORDS } from "../flag/index.js";

export function existingFlags(
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
  constants: readonly FlagConstant[],
  edit: OverlayEditReading,
  gated: boolean,
): string[] {
  if (!overlaysReadable(files, overlays, edit)) {
    return [];
  }
  const values = new Map<string, unknown[]>();
  for (const { features } of overlays) {
    for (const [name, value] of Object.entries(features ?? {})) {
      values.set(name, [...(values.get(name) ?? []), value]);
    }
  }
  const { kept, owners } = prereqSplit(files);
  const reads = readsFlag(
    gated ? kept.filter((f) => !editsOverlay(f)) : kept,
    constants,
    true,
  );
  const read = [...values.keys()].filter((n) => reads(n) || owners.includes(n));
  return read.length > 0 &&
    read.every((name) => values.get(name)?.every((v) => v === false))
    ? read
    : [];
}

const RECORD = /"flag"\s*:\s*"([^"]+)"\s*,\s*"environment"\s*:\s*"([^"]+)"/g;

const addedText = (file: ChangedFile | undefined): string =>
  (file?.after ?? [])
    .filter((line) => line.added)
    .map((line) => line.text)
    .join("\n");

function recordedHere(files: readonly ChangedFile[], label: string): boolean {
  const records = files.find((f) => f.path === ACTIVATION_RECORDS);
  return [...addedText(records).matchAll(RECORD)].some(
    (m) => `${m[1]}@${m[2]}` === label,
  );
}

export function flipEntered(
  files: readonly ChangedFile[],
  flags: readonly FlagChange[],
  overlays: readonly BaseOverlay[],
): boolean {
  const [flip] = flags;
  if (flags.length !== 1 || flip === undefined || !flip.value) {
    return false;
  }
  const declared = overlays.find((o) => o.environment === flip.environment)
    ?.features?.[flip.flag];
  return (
    declared === false &&
    recordedHere(files, `${flip.flag}@${flip.environment}`)
  );
}
