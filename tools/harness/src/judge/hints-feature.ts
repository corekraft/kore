import type { ChangedFile } from "./diff.js";
import {
  componentGates,
  editsMapping,
  NO_COMPONENTS,
  type ComponentGate,
  type ComponentReader,
} from "./component-reach.js";
import { nonTestSources } from "./source-kind.js";
import {
  NO_GATE_TEXTS,
  offEverywhere,
  upstreamGates,
  type GateTexts,
  type UpstreamGate,
} from "./upstream-gate.js";

export { NO_GATE_TEXTS };
export type { GateTexts };

export const OVERLAY = /^infra\/environments\/([^/]+)\/environment\.yaml$/;

export interface FeatureGates extends GateTexts {
  readonly components?: ComponentReader;
}

export function overlaysReadable(
  files: readonly ChangedFile[],
  overlays: readonly { features: Record<string, unknown> | null }[],
): boolean {
  return (
    !files.some((f) => [f.path, f.previousPath].some((p) => OVERLAY.test(p))) &&
    overlays.length > 0 &&
    overlays.every((o) => o.features !== null)
  );
}

export function featureFlaggedGates(
  files: readonly ChangedFile[],
  overlays: readonly { features: Record<string, unknown> | null }[],
  gates: FeatureGates,
): { upstream: UpstreamGate[]; reached: ComponentGate[] } {
  if (!overlaysReadable(files, overlays)) {
    return { upstream: [], reached: [] };
  }
  const off = offEverywhere(overlays);
  const sources = nonTestSources(files);
  return {
    upstream: upstreamGates(sources, off, gates),
    reached: editsMapping(files.flatMap((f) => [f.path, f.previousPath]))
      ? []
      : componentGates(
          sources.map((f) => f.path),
          off,
          gates.components ?? NO_COMPONENTS,
        ).gates,
  };
}
