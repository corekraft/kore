import type { ChangedFile } from "./diff.js";
import type { Pattern } from "./declaration.js";
import { isTooling } from "./tooling.js";
import {
  addsSource,
  CODE,
  TEST_FILE,
  touchesCharter,
  unreadable,
} from "./none-files.js";
import { readsFlag, type FlagConstant } from "./hints-reads.js";
import {
  featureFlaggedGates,
  NO_GATE_TEXTS,
  OVERLAY,
  overlayEditOf,
  type FeatureGates,
} from "./hints-feature.js";
import { allQuiet, NOT_BEHAVIOUR } from "./source-kind.js";
import {
  appDeclaredReadingOf,
  appFlagChanges,
  existingFlags,
  flipEntered,
  productionTurnOns,
  undeclaredAppFlags,
  unreadableAppFlagFiles,
} from "./feature-flags.js";
export { NOT_BEHAVIOUR };
export type { FlagConstant };

export interface FlagChange {
  flag: string;
  environment: string;
  value: boolean;
}

export type Hints = Record<string, unknown>;

export interface BaseOverlay {
  environment: string;
  features: Record<string, unknown> | null;
  production?: boolean;
}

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

export function flagChanges(files: readonly ChangedFile[]): FlagChange[] {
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

type Builder = (
  files: readonly ChangedFile[],
  overlays: readonly BaseOverlay[],
  constants: readonly FlagConstant[],
  gates: FeatureGates,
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
    const flags = [...flagChanges(files), ...appFlagChanges(files)];
    if (flags.length > 0) {
      const undeclared = undeclaredAppFlags(files, overlays);
      const production = productionTurnOns(flagChanges(files), overlays);
      const appProduction = productionTurnOns(appFlagChanges(files), overlays);
      return {
        flags,
        flagPresentAndOff:
          flags.every((f) => !f.value) || flipEntered(files, flags, overlays),
        ...(undeclared.length > 0 ? { undeclaredAppFlags: undeclared } : {}),
        ...(production.length > 0 ? { productionTurnOns: production } : {}),
        ...(appProduction.length > 0
          ? { productionAppFlagTurnOns: appProduction }
          : {}),
      };
    }
    const edit = overlayEditOf(files, overlays, constants, gates.overlayEdit);
    const read = existingFlags(
      files,
      overlays,
      constants,
      edit,
      gates.overlayEdit !== undefined,
    );
    if (read.length > 0) {
      return { flags, flagPresentAndOff: true, existingFlags: read };
    }
    const app = appDeclaredReadingOf(files, overlays, gates.appDeclared);
    if (app?.refusals.length === 0) {
      return { flags, flagPresentAndOff: true, appDeclaredFlags: app.gates };
    }
    const { upstream, reached } = featureFlaggedGates(
      files,
      overlays,
      gates,
      edit,
    );
    return {
      flags,
      flagPresentAndOff: false,
      ...(app === undefined ? {} : { appDeclaredRefusals: app.refusals }),
      ...(upstream.length > 0 ? { upstreamGates: upstream } : {}),
      ...(reached.length > 0 ? { componentGates: reached } : {}),
      ...(gates.overlayEdit !== undefined && !edit.ok
        ? { overlayEditRefusal: edit.reason }
        : {}),
    };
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
    charterPaths: files.filter(touchesCharter).map(named),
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
  gates: FeatureGates = NO_GATE_TEXTS,
): Hints {
  const hints = BUILDERS[pattern](files, overlays, constants, gates);
  const unreadableFiles = unreadableAppFlagFiles(files, overlays);
  const { appFlagRefusals } = gates;
  const refused = appFlagRefusals === undefined ? {} : { appFlagRefusals };
  return unreadableFiles.length > 0 && pattern === "feature-flagged"
    ? { ...hints, ...refused, unreadableAppFlagFiles: unreadableFiles }
    : { ...hints, ...refused };
}
