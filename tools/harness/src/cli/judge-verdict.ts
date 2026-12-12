import { trailOf, type Trail } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { ownerLoginFor } from "./judge-owner.js";

export { carryJson, carryLines } from "./judge-carry-output.js";

export interface TrailTarget {
  readonly root: string;
  readonly repo: string;
  readonly pr: number;
  readonly rerun: string;
}

export async function trailFor(
  context: CommandContext,
  target: TrailTarget,
): Promise<Trail> {
  return await trailOf(context, {
    root: target.root,
    repo: target.repo,
    pr: target.pr,
    owner: await ownerLoginFor(context, target.repo),
    rerun: target.rerun,
  });
}
