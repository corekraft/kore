import { NONE, type Pattern } from "./declaration.js";
import type { ChangedFile } from "./diff.js";
import { hintsFor } from "./hints.js";
import {
  flagSources,
  gateTextsOf,
  type Api,
  type FlagSources,
} from "./manifest-source.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";

type Gates = Parameters<typeof hintsFor>[4];
type View = { baseSha: string; headSha: string };

export interface ProductionRead extends FlagSources {
  gates: Gates;
}

const NO_GATES: Gates = {
  before: new Map<string, string>(),
  after: new Map<string, string>(),
};

export async function productionRead(
  pattern: Pattern,
  api: Api,
  repo: string,
  view: View,
  files: readonly ChangedFile[],
): Promise<ProductionRead> {
  if (pattern !== "feature-flagged" && pattern !== NONE) {
    return { overlays: [], constants: [], unreadable: [], gates: NO_GATES };
  }
  const sources = await flagSources(
    api,
    repo,
    view,
    files,
    pattern === "feature-flagged",
  );
  const gates: Gates =
    pattern === "feature-flagged"
      ? {
          ...(await gateTextsOf(api, repo, view.baseSha, view.headSha, files)),
          ...(await overlayEditGatesOf(
            sources.overlays,
            api,
            repo,
            view,
            files,
          )),
        }
      : NO_GATES;
  return { ...sources, gates };
}
