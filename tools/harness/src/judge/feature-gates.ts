import { readAppFlags } from "./app-flag-declarations.js";
import type { ChangedFile } from "./diff.js";
import type { BaseOverlay } from "./hints.js";
import type { FeatureGates } from "./hints-feature.js";
import type { Api } from "./manifest-source.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";
import { overlayLayersOn } from "./overlay-layers-flag.js";

export const APP_FLAG_REFUSALS_FLAG = "judge-app-flag-refusals";
export const APP_FLAG_RULE = "judge-app-flag-refusals";

export type AppFlagRefusalMode = "audit" | "enforce";

export function appFlagRefusalModeOf(
  rules: readonly { rule: string; mode: string }[],
): AppFlagRefusalMode {
  return rules.some((r) => r.rule === APP_FLAG_RULE && r.mode === "enforce")
    ? "enforce"
    : "audit";
}

export function appFlagModeGate(
  overlays: readonly BaseOverlay[],
  mode: AppFlagRefusalMode | undefined,
): { appFlagMode?: AppFlagRefusalMode } {
  return overlayLayersOn(overlays, APP_FLAG_REFUSALS_FLAG)
    ? { appFlagMode: mode ?? "audit" }
    : {};
}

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
): Promise<Pick<FeatureGates, "appFlagRefusals">> {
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
  return refused.length === 0 ? {} : { appFlagRefusals: refused };
}

export async function featureGatesOf(
  overlays: readonly BaseOverlay[],
  api: Api,
  repo: string,
  view: View,
  files: readonly ChangedFile[],
): Promise<Pick<FeatureGates, "overlayEdit" | "appFlagRefusals">> {
  return {
    ...(await overlayEditGatesOf(overlays, api, repo, view, files)),
    ...(await appFlagRefusalOf(overlays, api, repo, view, files)),
  };
}
