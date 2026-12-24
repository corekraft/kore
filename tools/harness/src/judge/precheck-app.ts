import type { CommandContext } from "../runtime/index.js";
import { carryOf } from "./carry-option.js";
import type { Checks, PrView } from "./checks.js";
import { gatherAppChecks } from "./checks-app.js";
import { readDiff } from "./pr-read.js";
import { ignoredVerdictLine, trustOf } from "./trusted-comments.js";

export const APP_UNVERIFIED =
  "the safety pattern is not compared with the diff in app mode; only the declaration is checked";

export interface AppTarget {
  root: string;
  repo: string;
  pr: number;
  reviewers: readonly string[];
  view: PrView;
}

export interface AppRead {
  checks: Checks;
  unverified: string[];
}

export async function readAppChecks(
  context: CommandContext,
  target: AppTarget,
): Promise<AppRead> {
  const { root, repo, pr, reviewers, view } = target;
  await readDiff(context, root, repo, pr, view);
  const carry = await carryOf(context.deps, root, view);
  const trust = await trustOf(context.deps.fs, root);
  const left = ignoredVerdictLine(view.comments, trust, pr);
  if (left !== undefined) {
    context.deps.stderr(`${left}\n`);
  }
  const gathered = await gatherAppChecks(
    context.deps.runner,
    root,
    { repo, pr, carry, trust },
    view,
    reviewers,
  );
  return {
    checks: gathered.checks,
    unverified: [APP_UNVERIFIED, ...gathered.unverified],
  };
}
