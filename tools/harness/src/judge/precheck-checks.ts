import type { CommandContext } from "../runtime/index.js";
import { gatherChecks, type Checks, type PrView } from "./checks.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import { lightReview } from "./light-review.js";
import { lightFields, type LightFields } from "./precheck-light.js";
import { withManifestSides, type Pattern } from "./precheck-pattern.js";
import { apiFor, readDiff } from "./pr-read.js";

export interface GatherRead {
  context: CommandContext;
  root: string;
  repo: string;
  pr: number;
  view: PrView;
  reviewers: readonly string[];
  declaration: { pattern: Pattern; idea: string | undefined };
}

export interface Gathered extends LightFields {
  api: ReturnType<typeof apiFor>;
  files: ChangedFile[];
  base: Checks;
}

export async function gatheredOf(read: GatherRead): Promise<Gathered> {
  const { context, root, repo, pr, view, reviewers, declaration } = read;
  const diff = await readDiff(context, root, repo, pr, view);
  const gathered = await gatherChecks(
    context.deps.runner,
    root,
    { repo, pr },
    view,
    reviewers,
  );
  const api = apiFor(context, root, repo, pr, diff.local);
  const files = await withManifestSides(
    parseDiff(diff.text),
    api,
    repo,
    view.baseSha,
    view.headSha,
  );
  const light = await lightFields(context, root, declaration, files, diff.text);
  const base =
    light.light === true
      ? { ...gathered, principlesReview: lightReview(view) }
      : gathered;
  return { api, files, base, ...light };
}
