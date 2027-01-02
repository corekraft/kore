import type { ChangedFile } from "./diff.js";
import {
  componentGates,
  editsMapping,
  NO_COMPONENTS,
  type ComponentGate,
  type ComponentReader,
} from "./component-reach.js";
import { nonTestSources } from "./source-kind.js";
import { CATALOG_PATH } from "./hostname-claims-tree.js";
import { readsFlag, type FlagConstant } from "./hints-reads.js";
import {
  editsOverlay,
  gatedOverlayEdits,
  NO_OVERLAY_EDIT,
  OVERLAY,
  type OverlayEditReading,
} from "./overlay-edit.js";
import type { OverlayEditSources } from "./overlay-edit-sources.js";
import {
  NO_GATE_TEXTS,
  offEverywhere,
  upstreamGates,
  type GateTexts,
  type UpstreamGate,
} from "./upstream-gate.js";

export { editsOverlay, NO_GATE_TEXTS, OVERLAY };
export type { GateTexts, OverlayEditReading };

export interface FeatureGates extends GateTexts {
  readonly components?: ComponentReader;
  readonly overlayEdit?: OverlayEditSources;
  readonly appFlagRefusals?: readonly {
    flag: string;
    environment: string;
    reason: string;
    form: string;
    file: string;
  }[];
  readonly appDeclared?: {
    readonly declared: ReadonlyMap<
      string,
      ReadonlyMap<string, boolean | undefined>
    >;
    readonly texts: ReadonlyMap<string, string>;
    readonly config?: ReadonlyMap<string, string | undefined>;
  };
}

const CATALOG_AND_OVERLAY: OverlayEditReading = {
  ok: false,
  reason: `The diff edits ${CATALOG_PATH} and an environment overlay together, so the valuesFlags that gate an added layer cannot be read as they will stand at head. Merge the catalog edit in a separate pull request first, then rerun.`,
};

export function overlayEditOf(
  files: readonly ChangedFile[],
  overlays: readonly { features: Record<string, unknown> | null }[],
  constants: readonly FlagConstant[],
  sources: OverlayEditSources | undefined,
): OverlayEditReading {
  if (sources === undefined) {
    return NO_OVERLAY_EDIT;
  }
  const names = files.flatMap((f) => [f.path, f.previousPath]);
  if (names.includes(CATALOG_PATH) && names.some((p) => OVERLAY.test(p))) {
    return CATALOG_AND_OVERLAY;
  }
  return gatedOverlayEdits(
    files,
    sources.befores,
    overlays,
    sources.catalog,
    readsFlag(
      files.filter((f) => !editsOverlay(f)),
      constants,
    ),
  );
}

export function overlaysReadable(
  files: readonly ChangedFile[],
  overlays: readonly { features: Record<string, unknown> | null }[],
  edit: OverlayEditReading = NO_OVERLAY_EDIT,
): boolean {
  return (
    (!files.some(editsOverlay) || edit.ok) &&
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
