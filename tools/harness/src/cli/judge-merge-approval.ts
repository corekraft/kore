import { approvalFor, trailOf, type Approval } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { ownerLoginFor } from "./judge-owner.js";
import { repoOf } from "./judge-shared.js";
import { appModeOf } from "./judge-target.js";

export interface Target {
  readonly repo: string;
  readonly app: boolean;
}

export interface Scope extends Target {
  readonly context: CommandContext;
  readonly root: string;
  readonly pr: number;
}

export async function targetOf(context: CommandContext): Promise<Target> {
  return { repo: await repoOf(context), app: await appModeOf(context) };
}

export function repoHint(app: boolean, repo: string): string {
  return app ? ` --repo ${repo}` : "";
}

export async function approvalOf(
  scope: Scope,
  head: string,
): Promise<Approval> {
  const { context, root, repo, pr, app } = scope;
  const hint = repoHint(app, repo);
  const trail = await trailOf(context, {
    root,
    repo,
    pr,
    owner: await ownerLoginFor(context, repo),
    rerun: `harness judge merge ${pr}${hint}`,
  });
  return approvalFor(trail, head, pr, {
    merge: `harness judge merge ${pr}${hint}`,
  });
}
