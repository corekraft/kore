import type { CommandContext } from "../runtime/index.js";
import type { Pattern } from "./declaration.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import {
  gatherChecks,
  type Check,
  type Checks,
  type HostnameClaimReport,
  type PrView,
} from "./checks.js";
import { withManifestSides } from "./manifest-source.js";
import { lightReview } from "./light-review.js";
import { lightFields, type LightFields } from "./precheck-light.js";
import { apiFor } from "./pr-read.js";

export type { LightFields };

export interface GatherRead {
  context: CommandContext;
  root: string;
  repo: string;
  pr: number;
  view: PrView;
  reviewers: readonly string[];
  declaration: { pattern: Pattern; idea: string | undefined };
  diff: { text: string; local: boolean };
}

export interface Gathered extends LightFields {
  api: ReturnType<typeof apiFor>;
  files: ChangedFile[];
  base: Checks;
}

export async function gatheredOf(read: GatherRead): Promise<Gathered> {
  const { context, root, repo, pr, view, reviewers, declaration } = read;
  const gathered = await gatherChecks(
    context.deps.runner,
    root,
    { repo, pr },
    view,
    reviewers,
  );
  const api = apiFor(context, root, repo, pr, read.diff.local);
  const files = await withManifestSides(
    parseDiff(read.diff.text),
    api,
    repo,
    view.baseSha,
    view.headSha,
  );
  const light = await lightFields(
    context,
    root,
    declaration,
    files,
    read.diff.text,
  );
  const base =
    light?.light === true
      ? { ...gathered, principlesReview: lightReview(view) }
      : gathered;
  return { api, files, base, ...light };
}

export const readyOf = (
  verdict: { patternMatches: boolean },
  checks: Checks,
  hostnames: HostnameClaimReport,
  release: Check | undefined,
): boolean =>
  verdict.patternMatches &&
  Object.values(checks).every((c) => c.result === "pass") &&
  hostnames.refusals.length === 0 &&
  release?.result !== "fail";
