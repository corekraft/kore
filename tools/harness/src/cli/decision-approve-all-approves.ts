import { approveAllsOf, type ApproveAll } from "../decision/index.js";
import type { CommandContext } from "../runtime/index.js";
import { readOwnerItems, type Result } from "./decision-approve-all-reads.js";
import { ownerLogin } from "./poll-helpers.js";

export async function approvesOf(
  context: CommandContext,
  repo: string,
): Promise<Result<{ owner: string; approves: ApproveAll[] }>> {
  const owner = await ownerLogin(context, repo);
  if (typeof owner !== "string") {
    return { error: owner.error };
  }
  const items = await readOwnerItems(context, repo);
  if ("error" in items) {
    return items;
  }
  return {
    value: { owner, approves: approveAllsOf(items.value.comments, owner) },
  };
}
