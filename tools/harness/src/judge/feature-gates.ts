import { readAppFlags } from "./app-flag-declarations.js";
import type { ChangedFile } from "./diff.js";
import type { BaseOverlay } from "./hints.js";
import type { FeatureGates } from "./hints-feature.js";
import { gateTextsOf, type Api } from "./manifest-source.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";
import { overlayLayersOn } from "./overlay-layers-flag.js";

export const APP_FLAG_REFUSALS_FLAG = "judge-app-flag-refusals";

interface View {
  baseSha: string;
  headSha: string;
}

async function appFlagRefusalOf(
  overlays: readonly BaseOverlay[],
  api: Api,
  repo: string,
  { baseSha, headSha }: View,
  files: readonly ChangedFile[],
): Promise<{ appFlagRefusal?: string }> {
  if (!overlayLayersOn(overlays, APP_FLAG_REFUSALS_FLAG)) {
    return {};
  }
  const read = { api, repo, baseSha, headSha, files, overlays };
  const { refused } = await readAppFlags(read);
  const each = refused.map(
    (r) => `${r.flag} in ${r.environment} is refused: ${r.reason}`,
  );
  return each.length === 0 ? {} : { appFlagRefusal: each.join("; ") };
}

export async function featureGatesOf(
  overlays: readonly BaseOverlay[],
  api: Api,
  repo: string,
  view: View,
  files: readonly ChangedFile[],
): Promise<FeatureGates> {
  return {
    ...(await gateTextsOf(api, repo, view.baseSha, view.headSha, files)),
    ...(await overlayEditGatesOf(overlays, api, repo, view, files)),
    ...(await appFlagRefusalOf(overlays, api, repo, view, files)),
  };
}
