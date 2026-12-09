import { isCharterPath } from "./charter-paths.js";
import type { ChangedFile } from "./diff.js";
import type { Pattern } from "./declaration.js";
import { isTooling } from "./tooling.js";
import { addsSource, CODE, TEST_FILE, unreadable } from "./none-files.js";
import { prereqSplit } from "./hints-prereq.js";
import {
  allQuiet,
  NOT_BEHAVIOUR,
  nonTestSources,
  testSupport,
} from "./source-kind.js";
export { NOT_BEHAVIOUR };
import {
  NO_GATE_TEXTS,
  offEverywhere,
  upstreamGates,
  type GateTexts,
} from "./upstream-gate.js";

export interface FlagChange {
  flag: string;
  environment: string;
  value: boolean;
}

export type Hints = Record<string, unknown>;

export interface BaseOverlay {
  environment: string;
  features: Record<string, unknown> | null;
}

export interface FlagConstant {
  name: string;
  flag: string;
}

const OVERLAY = /^infra\/environments\/([^/]+)\/environment\.yaml$/;
const ENTRY = /"?([\w.-]+)"?\s*:\s*(true|false)\b/g;
const INLINE = /^\s*"?features"?\s*:\s*\{(.*)\}\s*,?\s*$/;
const OPEN = /^\s*"?features"?\s*:\s*\{(.*)$/;
const KEY_ONLY = /^\s*"?features"?\s*:\s*$/;
const BRACE = /^\s*\{(.*)$/;
const CLOSE = /^[^"]*\}/;
const CLUSTER = /^(apps|infra|catalog)\/|(^|\/)charts?\//;

export function clusterFacing(files: readonly ChangedFile[]): boolean {
  return files.some(
    (f) =>
      !isTooling(f) &&
      [f.path, f.previousPath].some(
        (p) => CLUSTER.test(p) && !NOT_BEHAVIOUR.test(p),
      ),
  );
}

const IMAGE_QUIET =
  /^images\/[A-Za-z0-9][\w.-]*\/(package\.json|package-lock\.json|src\/[^/]+\.test\.js)$/;
const imageQuiet = (f: ChangedFile) =>
  [f.path, f.previousPath].every((p) => IMAGE_QUIET.test(p));

function entries(text: string, environment: string): FlagChange[] {
  return [...text.matchAll(ENTRY)].flatMap((m) =>
    m[1] === undefined
      ? []
      : [{ flag: m[1], environment, value: m[2] === "true" }],
  );
}

function headFeatures(file: ChangedFile): Record<string, unknown> | undefined {
  const text = file.sides?.after;
  if (text === undefined) {
    return undefined;
  }
  try {
    const features = (JSON.parse(text) as { features?: unknown }).features;
    return typeof features === "object" && features !== null
      ? (features as Record<string, unknown>)
      : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

function overlayFlags(file: ChangedFile, environment: string): FlagChange[] {
  const features = headFeatures(file);
  if (features !== undefined) {
    return file.added
      .flatMap((text) => entries(text, environment))
      .filter((f) => features[f.flag] === f.value);
  }
  return hunkFlags(file, environment);
}

function hunkFlags(file: ChangedFile, environment: string): FlagChange[] {
  const found: FlagChange[] = [];
  let inside = false;
  let keyOnly = false;
  for (const { added, text } of file.after) {
    const brace = keyOnly ? BRACE.exec(text) : null;
    keyOnly = KEY_ONLY.test(text);
    if (brace) {
      const rest = brace[1] ?? "";
      inside = !CLOSE.test(rest);
      found.push(...(added ? entries(rest, environment) : []));
      continue;
    }
    const inline = INLINE.exec(text);
    if (inline?.[1] !== undefined) {
      inside = false;
      found.push(...(added ? entries(inline[1], environment) : []));
    } else if (OPEN.test(text)) {
      inside = true;
      const rest = OPEN.exec(text)?.[1] ?? "";
      found.push(...(added ? entries(rest, environment) : []));
    } else if (inside) {
      if (CLOSE.test(text)) {
        inside = false;
      } else if (added) {
        found.push(...entries(text, environment));
      }
    }
  }
  return found;
}

function flagChanges(files: readonly ChangedFile[]): FlagChange[] {
  return files.flatMap((file) => {
    const environment = OVERLAY.exec(file.path)?.[1];
    return environment === undefined ? [] : overlayFlags(file, environment);
  });
}

const deletedFiles = (files: readonly ChangedFile[]) =>
  files.filter((f) => f.deleted).map((f) => f.path);

const GENERATED = new Set(["skills/bin/harness.mjs"]);
const authored = (files: readonly ChangedFile[]) =>
  files.filter((f) => !GENERATED.has(f.path));

const removedLines = (files: readonly ChangedFile[]) =>
  authored(files).reduce((sum, f) => sum + f.removed, 0);

const netRemovedLines = (files: readonly ChangedFile[]) =>
  authored(files).reduce((sum, f) => sum + f.netRemoved, 0);

const named = (f: ChangedFile) =>
  f.path === f.previousPath ? f.path : `${f.previousPath} -> ${f.path}`;

const TEST_CHANGE = /\.(spec|test)\.[cm]?[jt]sx?$/;

const EXTERNAL_ACTS =
  /^(\.github\/|\.claude\/|infra\/|.*\.sql$|.*\/migrations?\/)/;

const OUTSIDE_CALL =
  /\b(child_process|spawn|spawnSync|execFile|execFileSync|execSync|fork|fetch|homedir)\b|(?<![.\w])exec\(|(?<![\w$.])run\(|\brunner\.run\(|\brm(?:Sync)?\(|\bgh\(|\bapi\(|node:(?:net|http2|https|http|tls|dgram)\b|(?:\bfrom\s+|\brequire\(\s*|\bimport\(\s*)["'`](?:node:)?(?:net|http2|https|http|tls|dgram)["'`]|\{[^}]*\bHOME\b[^}]*\}\s*=\s*(?:process\.)?env\b|\benv(\.HOME\b|\[\s*["'`]HOME)|["'`]~\//;

const actsOutside = (f: ChangedFile) =>
  CODE.test(f.path) &&
  !TEST_FILE.test(f.path) &&
  f.added.some((line) => OUTSIDE_CALL.test(line));

function flagsOutsideLocal(
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
  constants: readonly FlagConstant[],
): string[] {
  const reads = readsFlag(files, constants);
  const added = flagChanges(files)
    .filter((f) => f.value && f.environment !== "local")
    .map((f) => `${f.flag} in ${f.environment}`);
  const read = overlays
    .filter((o) => o.environment !== "local")
    .flatMap((o) =>
      Object.entries(o.features ?? {})
        .filter(([name, value]) => value === true && reads(name))
        .map(([name]) => `${name} in ${o.environment}`),
    );
  return [...new Set([...added, ...read])];
}

const quoted = (name: string) => [`"${name}"`, `'${name}'`, `\`${name}\``];

const IDENTIFIER = /[\w$]+/g;

const identifiersIn = (line: string): string[] => line.match(IDENTIFIER) ?? [];

function readsFlag(
  files: readonly ChangedFile[],
  constants: readonly FlagConstant[],
): (name: string) => boolean {
  const source = files
    .filter((f) => !allQuiet(f) && !testSupport(f))
    .flatMap((f) => f.added);
  return (name) => {
    const names = constants.filter((c) => c.flag === name).map((c) => c.name);
    return source.some(
      (line) =>
        quoted(name).some((q) => line.includes(q)) ||
        identifiersIn(line).some((id) => names.includes(id)),
    );
  };
}

const overlaysReadable = (
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
): boolean =>
  !files.some((f) => [f.path, f.previousPath].some((p) => OVERLAY.test(p))) &&
  overlays.length > 0 &&
  overlays.every((o) => o.features !== null);

function existingFlags(
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
  constants: readonly FlagConstant[],
): string[] {
  if (!overlaysReadable(files, overlays)) {
    return [];
  }
  const values = new Map<string, unknown[]>();
  for (const { features } of overlays) {
    for (const [name, value] of Object.entries(features ?? {})) {
      values.set(name, [...(values.get(name) ?? []), value]);
    }
  }
  const { kept, owners } = prereqSplit(files);
  const reads = readsFlag(kept, constants);
  const read = [...values.keys()].filter((n) => reads(n) || owners.includes(n));
  return read.length > 0 &&
    read.every((name) => values.get(name)?.every((v) => v === false))
    ? read
    : [];
}

type Builder = (
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
  constants: readonly FlagConstant[],
  gates: GateTexts,
) => Hints;

const BUILDERS: Record<Pattern, Builder> = {
  "no-behaviour-change": (files) => {
    const toolingPaths = files.filter(isTooling).map(named);
    const exempt = clusterFacing(files) ? () => false : imageQuiet;
    const behaviouralPaths = files
      .filter((f) => !isTooling(f) && !allQuiet(f) && !exempt(f))
      .map(named);
    return {
      behaviouralPaths,
      toolingPaths,
      noBehaviouralDiff: behaviouralPaths.length === 0,
    };
  },
  "feature-flagged": (files, overlays, constants, gates) => {
    const flags = flagChanges(files);
    if (flags.length > 0) {
      return { flags, flagPresentAndOff: flags.every((f) => !f.value) };
    }
    const read = existingFlags(files, overlays, constants);
    if (read.length > 0) {
      return { flags, flagPresentAndOff: true, existingFlags: read };
    }
    const upstream = overlaysReadable(files, overlays)
      ? upstreamGates(nonTestSources(files), offEverywhere(overlays), gates)
      : [];
    return upstream.length > 0
      ? { flags, flagPresentAndOff: false, upstreamGates: upstream }
      : { flags, flagPresentAndOff: false };
  },
  "dark-launched": (files) => {
    const flags = flagChanges(files);
    const on = flags.filter((f) => f.value);
    return {
      flags,
      flagOnlyInLocal:
        on.length > 0 && on.every((f) => f.environment === "local"),
    };
  },
  "branch-by-abstraction": (files) => {
    const deleted = deletedFiles(files);
    return { deletedFiles: deleted, oldPathRetained: deleted.length === 0 };
  },
  "expand-contract": (files) => {
    const net = netRemovedLines(files);
    const deleted = deletedFiles(files);
    return {
      removedLines: removedLines(files),
      netRemovedLines: net,
      deletedFiles: deleted,
      additiveOnly: net === 0 && deleted.length === 0,
    };
  },
  activation: () => ({}),
  none: (files, overlays, constants) => ({
    flagsOutsideLocal: flagsOutsideLocal(files, overlays, constants),
    charterPaths: files
      .filter((f) => [f.path, f.previousPath].some(isCharterPath))
      .map(named),
    clusterFacing: clusterFacing(files),
    testChanged: files.some((f) => TEST_CHANGE.test(f.path)),
    externalPaths: files
      .filter(
        (f) =>
          [f.path, f.previousPath].some((p) => EXTERNAL_ACTS.test(p)) ||
          actsOutside(f),
      )
      .map(named),
    addedSourceFiles: files.filter(addsSource).map((f) => f.path),
    uncheckedFiles: files.filter(unreadable).map(named),
    unreadableOverlays: overlays
      .filter((o) => o.features === null && o.environment !== "local")
      .map((o) => o.environment),
  }),
};

export function hintsFor(
  pattern: Pattern,
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[] = [],
  constants: readonly FlagConstant[] = [],
  gates: GateTexts = NO_GATE_TEXTS,
): Hints {
  return BUILDERS[pattern](files, overlays, constants, gates);
}
