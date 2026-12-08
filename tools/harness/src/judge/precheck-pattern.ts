import { bundleMainRoot, type CliDeps } from "../runtime/index.js";
import {
  gateNone,
  NONE,
  parseDeclaration,
  type Declaration,
  type Pattern,
} from "./declaration.js";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type Hints } from "./hints.js";
import { closedIssues, type PrClosing } from "./none-evidence.js";
import { flagSources, type Api } from "./manifest-source.js";
import { patternNoneOn } from "./pattern-none-flag.js";
import { provesAtBase } from "./proof-at-base.js";

export { frictionOf, type Friction } from "./declaration-audit.js";
export { releaseEvidence } from "./release-evidence.js";
export type { Declaration, Hints, Pattern };
export { parseDeclaration };

export async function declarationOf(
  deps: CliDeps,
  body: string,
): Promise<Declaration> {
  const declared = parseDeclaration(body);
  if (!declared.ok || declared.pattern !== NONE) {
    return declared;
  }
  return gateNone(
    declared,
    await patternNoneOn(deps.fs, await bundleMainRoot(deps)),
  );
}

export async function hintsOf(
  pattern: Pattern,
  api: Api,
  repo: string,
  view: PrClosing & { baseSha: string; body: string; headSha: string },
  files: readonly ChangedFile[],
): Promise<Hints> {
  const { overlays, constants, unreadable } =
    pattern === "feature-flagged" || pattern === NONE
      ? await flagSources(api, repo, view.baseSha, view.headSha)
      : { overlays: [], constants: [], unreadable: [] };
  const hints = hintsFor(pattern, files, overlays, constants);
  if (pattern !== NONE) {
    return hints;
  }
  return {
    ...hints,
    unreadableFlagSources: unreadable ?? [],
    provenAtBase: provesAtBase(view.body, view.headSha),
    title: view.title,
    closedIssues:
      view.closes === undefined
        ? undefined
        : await closedIssues(api, repo, view.closes),
  };
}
