import type { ChangedFile } from "./diff.js";
import {
  componentGates,
  editsMapping,
  NO_COMPONENTS,
  type ComponentGate,
  type ComponentReader,
} from "./component-reach.js";
import { nonTestSources } from "./source-kind.js";
import { readsFlag, type FlagConstant } from "./hints-reads.js";
import {
  gatedOverlayEdits,
  NO_OVERLAY_EDIT,
  OVERLAY,
  type OverlayEditReading,
} from "./overlay-edit.js";
import {
  NO_GATE_TEXTS,
  offEverywhere,
  upstreamGates,
  type GateTexts,
  type UpstreamGate,
} from "./upstream-gate.js";

export { NO_GATE_TEXTS, OVERLAY };
export type { GateTexts, OverlayEditReading };

export interface FeatureGates extends GateTexts {
  readonly components?: ComponentReader;
  readonly overlayBefores?: ReadonlyMap<string, string>;
  readonly catalog?: string | undefined;
}

export function overlayEditOf(
  files: readonly ChangedFile[],
  overlays: readonly { features: Record<string, unknown> | null }[],
  constants: readonly FlagConstant[],
  gates: FeatureGates,
): OverlayEditReading {
  return gatedOverlayEdits(
    files,
    gates.overlayBefores ?? new Map(),
    overlays,
    gates.catalog,
    readsFlag(files, constants),
  );
}

export function overlaysReadable(
  files: readonly ChangedFile[],
  overlays: readonly { features: Record<string, unknown> | null }[],
  edit: OverlayEditReading = NO_OVERLAY_EDIT,
): boolean {
  const editsOverlay = files.some((f) =>
    [f.path, f.previousPath].some((p) => OVERLAY.test(p)),
  );
  return (
    (!editsOverlay || edit.ok) &&
    overlays.length > 0 &&
    overlays.every((o) => o.features !== null)
  );
}

export function featureFlaggedGates(
  files: readonly ChangedFile[],
  overlays: readonly { features: Record<string, unknown> | null }[],
  gates: FeatureGates,
  edit: OverlayEditReading = NO_OVERLAY_EDIT,
): { upstream: UpstreamGate[]; reached: ComponentGate[] } {
  if (!overlaysReadable(files, overlays, edit)) {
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
