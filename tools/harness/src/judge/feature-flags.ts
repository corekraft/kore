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
import { APP_FLAG_FILE, appFlagPath } from "./overlay-features.js";
import { allQuiet, testSupport } from "./source-kind.js";

export interface UndeclaredAppFlag {
  flag: string;
  paths: string[];
}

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

const ENTRY = /"?([\w.-]+)"?\s*:\s*(true|false)\b/g;
const RECORD = /"flag"\s*:\s*"([^"]+)"\s*,\s*"environment"\s*:\s*"([^"]+)"/g;

const appOf = (flag: string): string => flag.slice(0, flag.indexOf("."));

const addedText = (file: ChangedFile | undefined): string =>
  (file?.after ?? [])
    .filter((line) => line.added)
    .map((line) => line.text)
    .join("\n");

export function appFlagChanges(files: readonly ChangedFile[]): FlagChange[] {
  return files.flatMap((file) => {
    const environment = APP_FLAG_FILE.exec(file.path)?.[1];
    return environment === undefined
      ? []
      : [...addedText(file).matchAll(ENTRY)].flatMap((m) =>
          m[1] === undefined
            ? []
            : [{ flag: m[1], environment, value: m[2] === "true" }],
        );
  });
}

export function undeclaredAppFlags(
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
): UndeclaredAppFlag[] {
  const declared = new Set(
    overlays.flatMap((o) => Object.keys(o.features ?? {})),
  );
  const apps = [
    ...new Set([...declared].filter((n) => n.includes(".")).map(appOf)),
  ];
  if (apps.length === 0) {
    return [];
  }
  const read = new RegExp(`["'\`](${apps.join("|")})\\.[\\w.-]+["'\`]`, "g");
  const names = new Set(
    files
      .filter((f) => !allQuiet(f) && !testSupport(f))
      .flatMap((f) => f.added)
      .flatMap((line) =>
        [...line.matchAll(read)].map((m) => m[0].slice(1, -1)),
      ),
  );
  return [...names]
    .filter((flag) => !declared.has(flag))
    .sort()
    .map((flag) => ({
      flag,
      paths: overlays.map((o) => appFlagPath(o.environment, appOf(flag))),
    }));
}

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

export function appFlagSuffix(
  undeclared: readonly UndeclaredAppFlag[] | undefined,
): string {
  return (undeclared ?? [])
    .map(
      ({ flag, paths }) =>
        `; the app flag ${flag} is declared in no file. The tool looked in ${paths.join(", ")}. Declare it in one of those files through a pull request, then rerun \`harness pr open\``,
    )
    .join("");
}
