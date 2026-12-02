import {
  FLAG_MANIFEST,
  environments,
  readOverlay,
  withoutFlag,
  withoutManifestEntry,
} from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";

export interface RetireEdit {
  path: string;
  original: string;
  text: string;
}

export interface RetireEdits {
  overlays: RetireEdit[];
  manifest: RetireEdit;
}

export async function retireEdits(
  fs: FileSystem,
  base: string,
  flag: string,
  manifestText: string,
): Promise<RetireEdits> {
  const overlays: RetireEdit[] = [];
  for (const name of await environments(fs, base)) {
    const overlay = await readOverlay(fs, base, name);
    if (Object.hasOwn(overlay.features, flag)) {
      overlays.push({
        path: overlay.path,
        original: overlay.text,
        text: withoutFlag(overlay, flag),
      });
    }
  }
  return {
    overlays,
    manifest: {
      path: FLAG_MANIFEST,
      original: manifestText,
      text: withoutManifestEntry(manifestText, flag),
    },
  };
}
