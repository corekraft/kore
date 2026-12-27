import { loopOwnerStopOn, standingHoldOf } from "../decision/index.js";
import type { StopComment } from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { ghJson, OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import { DEFAULT_REPO, ownerLogin } from "./poll-helpers.js";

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

export function commentOf(value: unknown): StopComment {
  const comment = obj(value);
  return {
    login: text(obj(comment["author"])["login"]),
    body: text(comment["body"]),
    at: text(comment["createdAt"]),
    url: text(comment["url"]),
  };
}

export async function stopFlagOn({ deps }: CommandContext): Promise<boolean> {
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    throw new FlagError(
      "Cannot find the main checkout from the harness bundle's location, so the loop-owner-stop flag cannot be read and nothing changed. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository.",
    );
  }
  return await loopOwnerStopOn(deps.fs, main);
}

export async function ownerStopOf(
  context: CommandContext,
  repo: string,
  owner: string,
): Promise<OwnerStop> {
  if (!(await stopFlagOn(context))) {
    return { stopped: false };
  }
  const view = await ghJson(context.deps.runner, "issue view", [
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

export async function stopReasonOf(
  context: CommandContext,
): Promise<string | undefined> {
  if (!(await stopFlagOn(context))) {
    return undefined;
  }
  const owner = await ownerLogin(context, DEFAULT_REPO);
  if (typeof owner !== "string") {
    throw new FlagError(owner.error);
  }
  const stop = await ownerStopOf(context, DEFAULT_REPO, owner);
  if ("error" in stop) {
    throw new FlagError(stop.error);
  }
  return stop.stopped ? stop.reason : undefined;
}
