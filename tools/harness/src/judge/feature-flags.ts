import type { ChangedFile, TrailLine } from "./diff.js";
import type { BaseOverlay, FlagChange } from "./hints.js";
import { readsFlag, type FlagConstant } from "./hints-reads.js";
import { prereqSplit } from "./hints-prereq.js";
import {
  editsOverlay,
  overlaysReadable,
  type OverlayEditReading,
} from "./hints-feature.js";
import { ACTIVATION_RECORDS } from "../flag/index.js";
import { APP_FLAG_FILE } from "./overlay-features.js";
export {
  appAccepted,
  appDeclaredReadingOf,
  appRefused,
} from "./app-declared-flags.js";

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

const ENTRY = /"?([\w.-]+)"?\s*:\s*(true|false)\b/g;

function valuesOf(
  trail: readonly TrailLine[],
  kind: TrailLine["kind"],
): Map<string, boolean> {
  return new Map(
    trail
      .filter((line) => line.kind === kind)
      .flatMap((line) => [...line.text.matchAll(ENTRY)])
      .map((m) => [m[1] ?? "", m[2] === "true"]),
  );
}

export function appFlagChanges(files: readonly ChangedFile[]): FlagChange[] {
  return files.flatMap((file) => {
    const environment = APP_FLAG_FILE.exec(file.path)?.[1];
    if (environment === undefined) {
      return [];
    }
    const before = valuesOf(file.trail, "removed");
    return [...valuesOf(file.trail, "added")]
      .filter(([flag, value]) => before.get(flag) !== value)
      .map(([flag, value]) => ({ flag, environment, value }));
  });
}

const NON_BOOLEAN_VALUE = /"([\w.-]+)"\s*:\s*(?!true\b|false\b|\{)[^,}\]\s]+/;

export function unreadableAppFlagFiles(
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
): string[] {
  return files
    .filter((file) => {
      const environment = APP_FLAG_FILE.exec(file.path)?.[1];
      const production = overlays.find(
        (overlay) => overlay.environment === environment,
      )?.production;
      return (
        environment !== undefined &&
        production === true &&
        file.after.some(
          (line) => line.added && NON_BOOLEAN_VALUE.test(line.text),
        )
      );
    })
    .map((file) => file.path);
}

export interface UndeclaredAppFlag {
  flag: string;
  environment: string;
  file: string;
}

export function undeclaredAppFlags(
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
): UndeclaredAppFlag[] {
  return files.flatMap((file) => {
    const environment = APP_FLAG_FILE.exec(file.path)?.[1];
    const features = overlays.find(
      (overlay) => overlay.environment === environment,
    )?.features;
    if (
      environment === undefined ||
      features === null ||
      features === undefined
    ) {
      return [];
    }
    return [...valuesOf(file.trail, "added")]
      .filter(([flag, value]) => value && !Object.hasOwn(features, flag))
      .map(([flag]) => ({ flag, environment, file: file.path }));
  });
}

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

export function productionTurnOns(
  flags: readonly FlagChange[],
  overlays: readonly BaseOverlay[],
): FlagChange[] {
  return flags.filter(
    (f) =>
      f.value &&
      overlays.some(
        (o) => o.environment === f.environment && o.production === true,
      ),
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
  const overlay = overlays.find((o) => o.environment === flip.environment);
  if (overlay?.production === true) {
    return false;
  }
  return (
    overlay?.features?.[flip.flag] === false &&
    recordedHere(files, `${flip.flag}@${flip.environment}`)
  );
}
