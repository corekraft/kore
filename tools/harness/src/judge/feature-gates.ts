import type { ChangedFile } from "./diff.js";
import { readAppFlags } from "./app-flag-declarations.js";
import type { BaseOverlay } from "./hints.js";
import type { FeatureGates } from "./hints-feature.js";
import { gateTextsOf, type Api } from "./manifest-source.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";

export async function featureGatesOf(
  api: Api,
  repo: string,
  view: {
    baseSha: string;
    headSha: string;
    activation?: { stop?: (() => Promise<string | undefined>) | undefined };
  },
  overlays: readonly BaseOverlay[],
  files: readonly ChangedFile[],
): Promise<FeatureGates> {
  const apps = await readAppFlags({
    api,
    repo,
    baseSha: view.baseSha,
    headSha: view.headSha,
    files,
    overlays,
    stop: view.activation?.stop,
  });
  return {
    ...(await gateTextsOf(api, repo, view.baseSha, view.headSha, files)),
    ...(await overlayEditGatesOf(overlays, api, repo, view, files)),
    appDeclaredOff: apps.off,
    appFlagRefusals: apps.refused,
  };
}
