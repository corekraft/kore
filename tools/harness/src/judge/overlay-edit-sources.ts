import type { ChangedFile } from "./diff.js";
import { CATALOG_PATH, fileAt } from "./hostname-claims-tree.js";
import type { BaseOverlay } from "./hints.js";
import { mergeBaseOf, type Api } from "./manifest-source.js";
import { OVERLAY } from "./overlay-edit.js";
import { OVERLAY_LAYERS_FLAG, overlayLayersOn } from "./overlay-layers-flag.js";

export interface OverlayEditSources {
  readonly catalog: string | undefined;
  readonly befores: ReadonlyMap<string, string>;
}

export async function overlayEditGatesOf(
  overlays: readonly BaseOverlay[],
  api: Api,
  repo: string,
  view: { baseSha: string; headSha: string },
  files: readonly ChangedFile[],
): Promise<{ overlayEdit?: OverlayEditSources }> {
  if (!overlayLayersOn(overlays, OVERLAY_LAYERS_FLAG)) {
    return {};
  }
  return {
    overlayEdit: await overlayEditSourcesOf(
      api,
      repo,
      view.baseSha,
      view.headSha,
      files,
    ),
  };
}

export async function overlayEditSourcesOf(
  api: Api,
  repo: string,
  baseSha: string,
  headSha: string,
  files: readonly ChangedFile[],
): Promise<OverlayEditSources> {
  const mergeBase = await mergeBaseOf(api, repo, baseSha, headSha);
  const [catalog, befores] = await Promise.all([
    fileAt(api, repo, CATALOG_PATH, mergeBase),
    overlayBeforesOf(api, repo, mergeBase, files),
  ]);
  return { catalog, befores };
}

async function overlayBeforesOf(
  api: Api,
  repo: string,
  mergeBase: string,
  files: readonly ChangedFile[],
): Promise<Map<string, string>> {
  const befores = new Map<string, string>();
  for (const f of files) {
    if (OVERLAY.test(f.path) && !f.deleted && f.previousPath === f.path) {
      const text = await fileAt(api, repo, f.path, mergeBase);
      if (text !== undefined) {
        befores.set(f.path, text);
      }
    }
  }
  return befores;
}
