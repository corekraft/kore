import { standingHoldOf, type StandingHold } from "../decision/index.js";
import type { CommandContext } from "../runtime/index.js";
import { flagAppClient, type FlagAppWrite } from "./flag-app-client.js";
import { ownerItemComments } from "./flag-app-hold-sync-comments.js";
import {
  connectionOf,
  FAILED,
  printOutcome,
  settingProblem,
} from "./flag-app-support.js";
import { DEFAULT_REPO, ownerLogin } from "./poll-helpers.js";

const ROUTE: FlagAppWrite = { method: "PUT", path: "/hold-all" };
const NO_HOLD_REASON =
  "No hold all comment of the owner stands on the owner-items issue at this check.";

export interface HoldAllBody {
  standing: boolean;
  since: string;
  reason: string;
}

export async function runHoldSync(context: CommandContext): Promise<number> {
  const { deps } = context;
  const problem = settingProblem(deps.env);
  if (problem !== undefined) {
    deps.stderr(`${problem}\n`);
    return FAILED;
  }
  const owner = await ownerLogin(context, DEFAULT_REPO);
  if (typeof owner !== "string") {
    deps.stderr(`${owner.error}\n`);
    return FAILED;
  }
  const comments = await ownerItemComments(deps.runner, DEFAULT_REPO);
  if ("error" in comments) {
    deps.stderr(
      `Nothing is sent to the flag service, because the owner's comments on the owner-items issue could not be read: ${comments.error}\n`,
    );
    return FAILED;
  }
  const body = bodyOf(
    standingHoldOf(comments.comments, owner),
    deps.clock.now().toISOString(),
  );
  const outcome = await flagAppClient(connectionOf(deps.env)).write(
    ROUTE,
    body,
  );
  return printOutcome(context, outcome);
}

function bodyOf(
  hold: StandingHold | undefined,
  checkedAt: string,
): HoldAllBody {
  return hold === undefined
    ? { standing: false, since: checkedAt, reason: NO_HOLD_REASON }
    : { standing: true, since: hold.at, reason: hold.url };
}
