import type { ChangedFile } from "./diff.js";
import {
  addedLayers,
  catalogComponents,
  gatedLayers,
  type GatedLayer,
  type Reading,
} from "./overlay-layers.js";
import { offEverywhere } from "./upstream-gate.js";

export const OVERLAY = /^infra\/environments\/([^/]+)\/environment\.yaml$/;

export const editsOverlay = (file: ChangedFile): boolean =>
  [file.path, file.previousPath].some((p) => OVERLAY.test(p));

export type OverlayEditReading = Reading<GatedLayer[]>;

export const NO_OVERLAY_EDIT: OverlayEditReading = {
  ok: false,
  reason:
    "The overlay edit was not read, so its layers cannot be checked against a flag. Make each environment overlay readable at the base and head commits, then rerun.",
};

const refuse = (reason: string) => ({ ok: false as const, reason });

function refusalOf(
  layer: GatedLayer,
  off: ReadonlySet<string>,
  readsFlag: (flag: string) => boolean,
): string | undefined {
  if (!layer.filtered) {
    return `The componentValues layer ${layer.path} of ${layer.component} is not declared filtered: infra/catalog/components.yaml does not set layersFilteredByValuesFlags on ${layer.component}, so kore may read each ${layer.component} layer whether or not its valuesFlags flag is on, and no flag can keep this layer dark. Merge that declaration to main in a separate pull request first only if kore filters this component's layers by valuesFlags. Otherwise, remove the layer from this change and add it in its own pull request with a live run, then rerun.`;
  }
  if (layer.flag === undefined) {
    return `The componentValues layer ${layer.path} of ${layer.component} has no valuesFlags entry in infra/catalog/components.yaml, so no flag gates it. The catalog is read at the base commit, so the valuesFlags entry must merge to main in a separate pull request first. Then rerun, or remove the layer from this change.`;
  }
  if (!off.has(layer.flag)) {
    return `The flag ${layer.flag} that gates ${layer.path} is not off in every environment overlay. The overlays are read at the base commit, so the flag must already be false on main, set by a separate pull request that merges first. Then rerun.`;
  }
  if (!readsFlag(layer.flag)) {
    return `The diff does not read ${layer.flag}, the flag that gates ${layer.path}. Read it in the code the layer serves, then rerun.`;
  }
  return undefined;
}

export function gatedOverlayEdits(
  files: readonly ChangedFile[],
  befores: ReadonlyMap<string, string>,
  overlays: readonly { features: Record<string, unknown> | null }[],
  catalog: string | undefined,
  readsFlag: (flag: string) => boolean,
): OverlayEditReading {
  const edited = files.filter(editsOverlay);
  if (edited.length === 0) {
    return { ok: true, value: [] };
  }
  const components = catalogComponents(catalog);
  if (!components.ok) {
    return components;
  }
  const layers: GatedLayer[] = [];
  for (const file of edited) {
    if (
      file.deleted ||
      file.status !== "modified" ||
      file.path !== file.previousPath
    ) {
      return refuse(
        file.status === "added"
          ? `${file.path} is added by this change, so it has no base commit to read its layers from. The overlay must merge to main in a separate pull request first. Then rerun.`
          : `${file.path} is renamed or deleted by this change, so its layers cannot be read apart from that. Edit the overlay in place, then rerun.`,
      );
    }
    const added = addedLayers(befores.get(file.path), file.sides?.after);
    if (!added.ok) {
      return added;
    }
    layers.push(...gatedLayers(added.value, components.value));
  }
  if (overlays.some((o) => o.features === null)) {
    return refuse(
      "An environment overlay's features cannot be read, so no flag can be shown off in every overlay. Make each environment.yaml readable JSON at the base commit, then rerun.",
    );
  }
  const off = offEverywhere(overlays);
  for (const layer of layers) {
    const reason = refusalOf(layer, off, readsFlag);
    if (reason !== undefined) {
      return refuse(reason);
    }
  }
  return { ok: true, value: layers };
}
