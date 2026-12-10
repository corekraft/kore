import { isDeepStrictEqual } from "node:util";
import type { ChangedFile } from "./diff.js";
import {
  componentGates,
  editsMapping,
  NO_COMPONENTS,
  type ComponentGate,
  type ComponentReader,
} from "./component-reach.js";
import { featuresOf, type OverlayFeatures } from "./overlay-features.js";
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

export interface OverlayView {
  readonly environment: string;
  readonly features: OverlayFeatures | null;
}

const touchesOverlay = (f: ChangedFile): boolean =>
  [f.path, f.previousPath].some((p) => OVERLAY.test(p));

function keepsFeatures(
  file: ChangedFile,
  overlays: readonly OverlayView[],
): boolean {
  const environment = OVERLAY.exec(file.path)?.[1];
  const base = overlays.find((o) => o.environment === environment)?.features;
  const head = featuresOf(file.sides?.after);
  return (
    !file.deleted &&
    file.status === "modified" &&
    file.path === file.previousPath &&
    base !== undefined &&
    base !== null &&
    head !== null &&
    isDeepStrictEqual(base, head)
  );
}

export function overlaysReadable(
  files: readonly ChangedFile[],
  overlays: readonly OverlayView[],
): boolean {
  return (
    files.every((f) => !touchesOverlay(f) || keepsFeatures(f, overlays)) &&
    overlays.length > 0 &&
    overlays.every((o) => o.features !== null)
  );
}

export function featureFlaggedGates(
  files: readonly ChangedFile[],
  overlays: readonly OverlayView[],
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
