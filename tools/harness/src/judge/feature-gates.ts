import type { ChangedFile } from "./diff.js";
import { declaredOffInProd } from "./app-flag-declarations.js";
import type { BaseOverlay } from "./hints.js";
import type { FeatureGates } from "./hints-feature.js";
import { gateTextsOf, type Api } from "./manifest-source.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";

export async function featureGatesOf(
  api: Api,
  repo: string,
  view: { baseSha: string; headSha: string },
  overlays: readonly BaseOverlay[],
  files: readonly ChangedFile[],
): Promise<FeatureGates> {
  return {
    ...(await gateTextsOf(api, repo, view.baseSha, view.headSha, files)),
    ...(await overlayEditGatesOf(overlays, api, repo, view, files)),
    appDeclaredOff: await declaredOffInProd({
      api,
      repo,
      headSha: view.headSha,
      files,
      overlays,
    }),
  };
}
