import { readAppFlags } from "./app-flag-declarations.js";
import type { ChangedFile } from "./diff.js";
import type { BaseOverlay } from "./hints.js";
import type { FeatureGates } from "./hints-feature.js";
import type { Api } from "./manifest-source.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";
import { overlayLayersOn } from "./overlay-layers-flag.js";

export const APP_FLAG_REFUSALS_FLAG = "judge-app-flag-refusals";

const NONPROD_APP_FLAGS = /^infra\/environments\/nonprod\/flags\/[^/]+\.json$/;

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
): Promise<Pick<FeatureGates, "appFlagRefusal">> {
  if (!overlayLayersOn(overlays, APP_FLAG_REFUSALS_FLAG)) {
    return {};
  }
  const { refused } = await readAppFlags({
    api,
    repo,
    baseSha,
    headSha,
    files: files.filter((f) => NONPROD_APP_FLAGS.test(f.path)),
    overlays,
  });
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
): Promise<Pick<FeatureGates, "overlayEdit" | "appFlagRefusal">> {
  return {
    ...(await overlayEditGatesOf(overlays, api, repo, view, files)),
    ...(await appFlagRefusalOf(overlays, api, repo, view, files)),
  };
}
