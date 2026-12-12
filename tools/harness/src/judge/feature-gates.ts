import { componentsFor } from "./component-sources.js";
import type { BaseOverlay } from "./hints.js";
import type { ChangedFile } from "./diff.js";
import { gateTextsOf, type Api } from "./manifest-source.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";

export async function featureGatesOf(
  api: Api,
  repo: string,
  view: { baseSha: string; headSha: string },
  overlays: readonly BaseOverlay[],
  files: readonly ChangedFile[],
) {
  return {
    ...(await gateTextsOf(api, repo, view.baseSha, view.headSha, files)),
    ...(await overlayEditGatesOf(overlays, api, repo, view, files)),
    components: await componentsFor(api, repo, view, overlays),
  };
}
