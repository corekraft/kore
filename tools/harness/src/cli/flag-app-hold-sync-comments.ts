import type { StopComment } from "../decision/index.js";
import { ghJson, OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import { commentOf } from "./owner-stop-gate.js";

export type OwnerComments = { comments: StopComment[] } | { error: string };

export async function ownerItemComments(
  runner: Runner,
  repo: string,
): Promise<OwnerComments> {
  const view = await ghJson(runner, "issue view", [
    "issue",
    "view",
    String(OWNER_ITEMS_ISSUE),
    "--repo",
    repo,
    "--json",
    "comments",
  ]);
  if (typeof view === "string") {
    return { error: view };
  }
  const fields: Record<string, unknown> =
    typeof view === "object" && view !== null
      ? (view as Record<string, unknown>)
      : {};
  const comments = fields["comments"];
  if (!Array.isArray(comments)) {
    return { error: "gh issue view printed no comment list." };
  }
  return { comments: comments.map((comment) => commentOf(comment)) };
}
