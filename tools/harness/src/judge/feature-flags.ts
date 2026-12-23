import type { ChangedFile, TrailLine } from "./diff.js";
import type { BaseOverlay, FlagChange } from "./hints.js";
import { readsFlag, type FlagConstant } from "./hints-reads.js";
import { prereqSplit } from "./hints-prereq.js";
import {
  editsOverlay,
  overlaysReadable,
  type FeatureGates,
  type OverlayEditReading,
} from "./hints-feature.js";
import { ACTIVATION_RECORDS } from "../flag/index.js";
import { APP_FLAG_FILE, APP_MANIFEST } from "./overlay-features.js";

const APP_TEST = /^apps\/[^/]+\/src\/test\//;

export function existingFlags(
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
  constants: readonly FlagConstant[],
  edit: OverlayEditReading,
  gates: Pick<FeatureGates, "overlayEdit" | "appDeclared">,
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
  const declared = gates.appDeclared ?? new Map<string, unknown[]>();
  for (const [name, defaults] of declared) {
    values.set(name, [...(values.get(name) ?? []), ...defaults]);
  }
  const { kept, owners } = prereqSplit(files);
  const code = (
    gates.overlayEdit === undefined
      ? kept
      : kept.filter((f) => !editsOverlay(f))
  ).filter((f) => !APP_MANIFEST.test(f.path));
  const reads = readsFlag(code, constants, true);
  const readsOutsideTests = readsFlag(
    code.filter((f) => !APP_TEST.test(f.path)),
    constants,
    true,
  );
  const read = [...values.keys()].filter(
    (n) =>
      (declared.has(n) ? readsOutsideTests(n) : reads(n)) || owners.includes(n),
  );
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
