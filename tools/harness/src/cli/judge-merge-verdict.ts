import { approvalFor, type Approval, type Carry } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { repoOf } from "./judge-shared.js";
import { appModeOf } from "./judge-target.js";
import { carryJson, carryLines, trailFor } from "./judge-verdict.js";

export { carryJson, carryLines } from "./judge-verdict.js";

export interface Target {
  readonly repo: string;
  readonly app: boolean;
}

export async function targetOf(context: CommandContext): Promise<Target> {
  return { repo: await repoOf(context), app: await appModeOf(context) };
}

export interface Verdict {
  readonly approval: Approval;
  readonly carries: readonly Carry[];
}

export interface Scope {
  readonly context: CommandContext;
  readonly root: string;
  readonly repo: string;
  readonly pr: number;
  readonly app: boolean;
}

export async function verdictOf(scope: Scope, head: string): Promise<Verdict> {
  const { context, root, repo, pr, app } = scope;
  const hint = repoHint(app, repo);
  const trail = await trailFor(context, {
    root,
    repo,
    pr,
    rerun: `harness judge merge ${pr}${hint}`,
  });
  const carries = trail.carries ?? [];
  try {
    return {
      approval: approvalFor(trail, head, pr, {
        merge: `harness judge merge ${pr}${hint}`,
      }),
      carries,
    };
  } catch (error) {
    printCarriesOf(context, pr, carries);
    throw error;
  }
}

function printCarriesOf(
  context: CommandContext,
  pr: number,
  carries: readonly Carry[],
): void {
  if (carries.length === 0) {
    return;
  }
  const { deps, json } = context;
  deps.stdout(
    json
      ? `${JSON.stringify({ pr, merged: false, ...carryJson(carries) })}\n`
      : carryLines(carries),
  );
}

export function repoHint(app: boolean, repo: string): string {
  return app ? ` --repo ${repo}` : "";
}
