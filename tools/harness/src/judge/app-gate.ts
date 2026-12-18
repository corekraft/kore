import { matchesGlob } from "node:path";
import { editsMapping } from "./component-reach.js";
import type { ChangedFile } from "./diff.js";
import { nonTestSources } from "./source-kind.js";

export const APP_RULE = "judge-app-gate";

export type AppGateMode = "audit" | "enforce";

export function appGateModeOf(
  rules: readonly { rule: string; mode: string }[],
): AppGateMode {
  return rules.some((r) => r.rule === APP_RULE && r.mode === "enforce")
    ? "enforce"
    : "audit";
}

const CHARTS = "apps/**/charts/**";

const sidesOf = (file: ChangedFile): string[] =>
  file.deleted ? [file.previousPath] : [file.path, file.previousPath];

const underGlob = (path: string, globs: readonly string[]): boolean =>
  globs.some((glob) => matchesGlob(path, glob));

function flagsCovering(
  file: ChangedFile,
  gatesMap: ReadonlyMap<string, readonly string[]>,
  off: ReadonlySet<string>,
): string[] {
  return [...gatesMap]
    .filter(
      ([flag, globs]) =>
        off.has(flag) && sidesOf(file).every((side) => underGlob(side, globs)),
    )
    .map(([flag]) => flag);
}

export function appGates(
  sources: readonly ChangedFile[],
  gatesMap: ReadonlyMap<string, readonly string[]>,
  off: ReadonlySet<string>,
): string[] {
  const touched = sources.flatMap(sidesOf);
  if (editsMapping(touched) || touched.some((p) => matchesGlob(p, CHARTS))) {
    return [];
  }
  const code = nonTestSources(sources);
  if (code.length === 0) {
    return [];
  }
  const gating = new Set<string>();
  for (const file of code) {
    const covering = flagsCovering(file, gatesMap, off);
    if (covering.length === 0) {
      return [];
    }
    covering.forEach((flag) => gating.add(flag));
  }
  return [...gating].sort();
}
