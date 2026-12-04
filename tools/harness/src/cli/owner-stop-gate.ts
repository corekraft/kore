import { loopOwnerStopOn, standingHoldOf } from "../decision/index.js";
import type { StopComment } from "../decision/index.js";
import { ghJson, OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";

export type OwnerStop =
  | { readonly stopped: false }
  | { readonly stopped: true; readonly reason: string }
  | { readonly error: string };

type Obj = Record<string, unknown>;
const obj = (value: unknown): Obj =>
  typeof value === "object" && value !== null ? (value as Obj) : {};
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

const unreadable = (cause: string): OwnerStop => ({
  error: `loop-owner-stop is on, but #${OWNER_ITEMS_ISSUE}'s comments could not be read, so the harness cannot tell whether the owner's hold all stands and changed nothing: ${cause}. Check gh auth status, then rerun.`,
});

function commentOf(value: unknown): StopComment {
  const comment = obj(value);
  return {
    login: text(obj(comment["author"])["login"]),
    body: text(comment["body"]),
    at: text(comment["createdAt"]),
    url: text(comment["url"]),
  };
}

export async function ownerStopOf(
  { deps }: CommandContext,
  root: string,
  repo: string,
  owner: string,
): Promise<OwnerStop> {
  if (!(await loopOwnerStopOn(deps.fs, root))) {
    return { stopped: false };
  }
  const view = await ghJson(deps.runner, "issue view", [
    "issue",
    "view",
    String(OWNER_ITEMS_ISSUE),
    "--repo",
    repo,
    "--json",
    "comments",
  ]);
  if (typeof view === "string") {
    return unreadable(view);
  }
  const comments = obj(view)["comments"];
  if (!Array.isArray(comments)) {
    return unreadable("gh issue view printed no comment list");
  }
  const hold = standingHoldOf(comments.map(commentOf), owner);
  return hold === undefined
    ? { stopped: false }
    : {
        stopped: true,
        reason: `The owner's hold all on #${OWNER_ITEMS_ISSUE} stands since ${hold.at} (${hold.url}). It stays until the owner writes an untagged resume on #${OWNER_ITEMS_ISSUE}.`,
      };
}
