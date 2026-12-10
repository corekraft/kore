import {
  FLAG_MANIFEST,
  environments,
  readOverlay,
  withRetiredMark,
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
  kept: string[];
  manifest: RetireEdit;
}

export async function retireEdits(
  fs: FileSystem,
  base: string,
  flag: string,
  manifestText: string,
  keepLocal: boolean,
): Promise<RetireEdits> {
  const overlays: RetireEdit[] = [];
  const kept: string[] = [];
  for (const name of await environments(fs, base)) {
    const overlay = await readOverlay(fs, base, name);
    const declared = Object.hasOwn(overlay.features, flag);
    if (declared && keepLocal && name === "local") {
      kept.push(overlay.path);
    } else if (declared) {
      overlays.push({
        path: overlay.path,
        original: overlay.text,
        text: withoutFlag(overlay, flag),
      });
    }
  }
  if (keepLocal) {
    kept.push(FLAG_MANIFEST);
  }
  return {
    overlays,
    kept,
    manifest: {
      path: FLAG_MANIFEST,
      original: manifestText,
      text: keepLocal
        ? withRetiredMark(manifestText, flag)
        : withoutManifestEntry(manifestText, flag),
    },
  };
}
