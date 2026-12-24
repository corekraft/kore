import {
  stageClockGhOf,
  type ReturnNotice,
  type SeriesInput,
  type StageClockTicketGh,
} from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { flagAppClient } from "./flag-app-client.js";
import { followFlag, type FollowDeps } from "./flag-app-follow-flag.js";
import {
  followOptionsOf,
  type FollowOptions,
} from "./flag-app-follow-options.js";
import {
  actionLineOf,
  CommentAuthorError,
  returnGhFor,
  returnRunnerOf,
  type FollowAction,
} from "./flag-app-follow-return.js";
import {
  flagListOf,
  noticesOf,
  readFlagState,
  seriesItemOf,
  type FlagState,
} from "./flag-app-follow-state.js";
import {
  connectionOf,
  FAILED,
  optionOf,
  printRefusal,
  settingProblem,
} from "./flag-app-support.js";

const REPO = "corekraft/kore";

class GhFailure extends Error {}

export async function runFollow(context: CommandContext): Promise<number> {
  const { deps } = context;
  const options = await followOptionsOf(
    (key) => optionOf(context, key),
    deps.fs,
  );
  if ("problem" in options) {
    return fail(context, options.problem);
  }
  const problem = settingProblem(deps.env);
  if (problem !== undefined) {
    return fail(context, problem);
  }
  const client = flagAppClient(connectionOf(deps.env));
  const answer = await client.notices(options.app);
  if (!answer.ok) {
    return printRefusal(context, answer.refusal);
  }
  const found = noticesOf(answer.body);
  if ("problem" in found) {
    return fail(context, found.problem);
  }
  const flags = flagListOf(options.series, found.notices);
  const read = await readStates(client, options.app, flags);
  if ("refusal" in read) {
    return printRefusal(context, read.refusal);
  }
  if ("problem" in read) {
    return fail(context, read.problem);
  }
  return followAll(context, options, found.notices, read.states);
}

function fail(context: CommandContext, message: string): number {
  context.deps.stderr(`${message}\n`);
  return FAILED;
}

async function readStates(
  client: ReturnType<typeof flagAppClient>,
  app: string,
  flags: string[],
) {
  const states: FlagState[] = [];
  for (const flag of flags) {
    const read = await readFlagState(client, app, flag);
    if (!("state" in read)) {
      return read;
    }
    states.push(read.state);
  }
  return { states };
}

async function followAll(
  context: CommandContext,
  options: FollowOptions,
  notices: ReturnNotice[],
  states: FlagState[],
): Promise<number> {
  const { deps } = context;
  const returnGh = await returnGhFor(context, REPO);
  if ("error" in returnGh) {
    return fail(context, returnGh.error);
  }
  const followDeps: FollowDeps = {
    app: options.app,
    rolloutTicket: options.rolloutTicket,
    now: deps.clock.now().toISOString(),
    runReturn: returnRunnerOf(context),
    returnGh: guardedReturnGh(returnGh.value),
    ticketGh: guardedTicketGh(stageClockGhOf(deps.runner, REPO)),
  };
  let code = 0;
  for (const state of states) {
    const notice = notices.find((candidate) => candidate.flag === state.flag);
    const item = seriesItemOf(
      state.flag,
      notice?.stage ?? state.stage,
      options.series,
    );
    const actions = await actionsOf(state, notice, item, followDeps);
    if (typeof actions === "string") {
      return fail(context, actions);
    }
    for (const action of actions) {
      deps.stdout(actionLineOf(action));
      if (action.kind === "return" && action.outcome.status !== "returned") {
        code = FAILED;
      }
    }
  }
  return code;
}

async function actionsOf(
  state: FlagState,
  notice: ReturnNotice | undefined,
  item: SeriesInput,
  deps: FollowDeps,
): Promise<FollowAction[] | string> {
  try {
    return await followFlag(state, notice, item, deps);
  } catch (error) {
    if (error instanceof CommentAuthorError) {
      return `Flag ${state.flag} is not checked against the rollout ticket: ${error.message}`;
    }
    if (error instanceof GhFailure) {
      return `gh failed for flag ${state.flag}: ${error.message}`;
    }
    throw error;
  }
}

async function viaGh<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof CommentAuthorError) {
      throw error;
    }
    throw new GhFailure(error instanceof Error ? error.message : String(error));
  }
}

function guardedReturnGh(gh: FollowDeps["returnGh"]): FollowDeps["returnGh"] {
  return {
    listComments: (ticket) => viaGh(() => gh.listComments(ticket)),
    createComment: (ticket, body) =>
      viaGh(() => gh.createComment(ticket, body)),
  };
}

function guardedTicketGh(gh: StageClockTicketGh): StageClockTicketGh {
  return {
    listOpenTickets: (flag, stage) =>
      viaGh(() => gh.listOpenTickets(flag, stage)),
    createTicket: (request) => viaGh(() => gh.createTicket(request)),
  };
}
