import {
  environments,
  readManifest,
  readOverlay,
  type ManifestEntry,
  type Overlay,
} from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import type { ActivationCell, Cell } from "./activation.js";

export async function readActivationCells(
  fs: FileSystem,
  root: string,
): Promise<ActivationCell[]> {
  const manifest = await readManifest(fs, root);
  const names = await environments(fs, root);
  const overlays = new Map<string, Overlay>();
  for (const name of names) {
    overlays.set(name, await readOverlay(fs, root, name));
  }
  const cells: ActivationCell[] = [];
  for (const entry of manifest) {
    if (entry.kind !== "feature" || entry.retired === true) {
      continue;
    }
    for (const env of names) {
      cells.push({
        feature: entry.name,
        env,
        cell: cellOf(entry, overlays.get(env)),
        since: null,
        reason: null,
      });
    }
  }
  return cells;
}

function cellOf(entry: ManifestEntry, overlay: Overlay | undefined): Cell {
  if (overlay === undefined || !entry.applies.includes(overlay.environment)) {
    return "blank";
  }
  return overlay.features[entry.name] === true ? "active" : "off";
}
