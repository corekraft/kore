import type { ChangedFile } from "./diff.js";
import type { Pattern } from "./declaration.js";
import { isTooling } from "./tooling.js";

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
export const NOT_BEHAVIOUR =
  /(\.md$|\.spec\.[cm]?[jt]sx?$|\.test\.[cm]?[jt]sx?$|^docs\/)/;

const CLUSTER = /^(apps|infra|catalog)\/|(^|\/)charts?\//;

/** Whether the diff touches what runs in a cluster: apps, infra, catalog or chart files, on either side of a rename. */
export function clusterFacing(files: readonly ChangedFile[]): boolean {
  return files.some(
    (f) =>
      !isTooling(f) &&
      [f.path, f.previousPath].some(
        (p) => CLUSTER.test(p) && !NOT_BEHAVIOUR.test(p),
      ),
  );
}

/**
 * An image's package manifest and lockfile, and its own tests (`src/*.test.js`, already quiet by NOT_BEHAVIOUR),
 * exactly as named. Quiet under no-behaviour-change only, and only while the diff is not cluster-facing (ADR 0203).
 * Both sides of a rename must match.
 */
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

/** The `features` object of the overlay at the head, or undefined when the file is absent or not JSON. */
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

/** Flags added to the `features` object of an overlay, placed by the head file when it is known, else by the hunk. */
function overlayFlags(file: ChangedFile, environment: string): FlagChange[] {
  const features = headFeatures(file);
  if (features !== undefined) {
    return file.added
      .flatMap((text) => entries(text, environment))
      .filter((f) => features[f.flag] === f.value);
  }
  return hunkFlags(file, environment);
}

/** Flags added to the `features` object of an overlay, written inline or over several lines, read from the hunk alone. */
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

/** Flags a diff adds to the environment overlays, where a feature flag is declared. */
function flagChanges(files: readonly ChangedFile[]): FlagChange[] {
  return files.flatMap((file) => {
    const environment = OVERLAY.exec(file.path)?.[1];
    return environment === undefined ? [] : overlayFlags(file, environment);
  });
}

const deletedFiles = (files: readonly ChangedFile[]) =>
  files.filter((f) => f.deleted).map((f) => f.path);

/** The bundle is built from the sources, so its removed lines say nothing about the change. */
const GENERATED = new Set(["skills/bin/harness.mjs"]);
const authored = (files: readonly ChangedFile[]) =>
  files.filter((f) => !GENERATED.has(f.path));

const removedLines = (files: readonly ChangedFile[]) =>
  authored(files).reduce((sum, f) => sum + f.removed, 0);

const netRemovedLines = (files: readonly ChangedFile[]) =>
  authored(files).reduce((sum, f) => sum + f.netRemoved, 0);

/** A file's path, or `old -> new` for a rename, so a message says what moved from where. */
const named = (f: ChangedFile) =>
  f.path === f.previousPath ? f.path : `${f.previousPath} -> ${f.path}`;

/** Docs and specs on both sides of a rename: moving a file into a doc name does not make it one. */
const allQuiet = (f: ChangedFile) =>
  [f.path, f.previousPath].every((p) => NOT_BEHAVIOUR.test(p));

const TEST_SUPPORT =
  /(\.fixtures\.[cm]?[jt]sx?$|-fixtures\.[cm]?[jt]sx?$|-support\.[cm]?[jt]sx?$|\.live\.[cm]?[jt]sx?$)/;

const TESTING_DIR = /(^|\/)testing\//;

const testSupport = (f: ChangedFile) =>
  [f.path, f.previousPath].every(
    (p) => TEST_SUPPORT.test(p) || TESTING_DIR.test(p),
  );

const quoted = (name: string) => [`"${name}"`, `'${name}'`, `\`${name}\``];

const IDENTIFIER = /[\w$]+/g;

const identifiersIn = (line: string): string[] => line.match(IDENTIFIER) ?? [];

function existingFlags(
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
  constants: readonly FlagConstant[],
): string[] {
  const edited = files.some((f) =>
    [f.path, f.previousPath].some((p) => OVERLAY.test(p)),
  );
  if (
    edited ||
    overlays.length === 0 ||
    overlays.some((o) => o.features === null)
  ) {
    return [];
  }
  const values = new Map<string, unknown[]>();
  for (const { features } of overlays) {
    for (const [name, value] of Object.entries(features ?? {})) {
      values.set(name, [...(values.get(name) ?? []), value]);
    }
  }
  const source = files
    .filter((f) => !allQuiet(f) && !testSupport(f))
    .flatMap((f) => f.added);
  const usesFlag = (name: string) => {
    const names = constants.filter((c) => c.flag === name).map((c) => c.name);
    return source.some(
      (line) =>
        quoted(name).some((q) => line.includes(q)) ||
        identifiersIn(line).some((id) => names.includes(id)),
    );
  };
  const read = [...values.keys()].filter(usesFlag);
  return read.length > 0 &&
    read.every((name) => values.get(name)?.every((v) => v === false))
    ? read
    : [];
}

const BUILDERS: Record<
  Pattern,
  (
    files: readonly ChangedFile[],
    overlays: readonly BaseOverlay[],
    constants: readonly FlagConstant[],
  ) => Hints
> = {
  "no-behaviour-change": (files) => {
    const toolingPaths = files.filter(isTooling).map(named);
    // A cluster-facing diff gets no image exemption at all, whatever else it touches.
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
  "feature-flagged": (files, overlays, constants) => {
    const flags = flagChanges(files);
    if (flags.length > 0) {
      return { flags, flagPresentAndOff: flags.every((f) => !f.value) };
    }
    const read = existingFlags(files, overlays, constants);
    return read.length > 0
      ? { flags, flagPresentAndOff: true, existingFlags: read }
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
};

/** Facts a judge needs to check the declared pattern against the diff; hints, not a verdict. */
export function hintsFor(
  pattern: Pattern,
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[] = [],
  constants: readonly FlagConstant[] = [],
): Hints {
  return BUILDERS[pattern](files, overlays, constants);
}
