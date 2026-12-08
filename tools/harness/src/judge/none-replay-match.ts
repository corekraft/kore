import type { CommandContext } from "../runtime/index.js";
import { NONE } from "./declaration.js";
import { parseDiff } from "./diff.js";
import { withManifestSides } from "./manifest-source.js";
import { requireReadIssues } from "./none-replay.js";
import { hintsOf } from "./precheck-pattern.js";
import { apiFor, readDiff, readPr } from "./pr-read.js";
import { assess } from "./verdict.js";

export async function matchesNone(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
): Promise<boolean> {
  const view = await readPr(context, root, repo, pr);
  const read = await readDiff(context, root, repo, pr, view);
  const api = apiFor(context, root, repo, pr, read.local);
  const files = await withManifestSides(
    parseDiff(read.text),
    api,
    repo,
    view.baseSha,
    view.headSha,
  );
  const hints = await hintsOf(NONE, api, repo, view, files);
  requireReadIssues(pr, hints);
  return assess(NONE, hints, files).patternMatches;
}
