import type { Command, CommandContext } from "../runtime/index.js";
import { flagAppClient } from "./flag-app-client.js";
import { flagAppHelp } from "./flag-app-help.js";
import { audienceCallOf, subjectRefOf } from "./flag-app-audience.js";
import { declareCallOf } from "./flag-app-declare.js";
import { runHoldSync } from "./flag-app-hold-sync.js";
import { recordStageEvent } from "./flag-app-stage-event.js";
import { advanceCallOf, returnCallOf } from "./flag-app-stage.js";
import { runRestore } from "./flag-app-restore.js";
import { retryCallOf } from "./flag-app-retry.js";
import { runUndo } from "./flag-app-undo.js";
import { holdCallOf, resumeCallOf } from "./flag-app-hold.js";
import { runSyncEvents } from "./flag-app-sync-events.js";
import { runStageRecord } from "./flag-app-stage-record.js";
import { runNotices } from "./flag-app-notices.js";
import { runFollow } from "./flag-app-follow.js";
import {
  connectionOf,
  FAILED,
  optionOf,
  printOutcome,
  printRefusal,
  sendCall,
  settingProblem,
} from "./flag-app-support.js";

const STATUS_USAGE = "Run `harness flag app status --app <app> --flag <flag>`.";

export const flagApp: Command = {
  help: flagAppHelp,
  summary:
    "read, declare, move, restore, undo, hold, resume or retry one app flag in the flag service; `flag app status` reads it, `flag app declare` declares it, `flag app advance` and `flag app return` move its stage, `flag app restore` returns a held flag to an earlier stage, `flag app undo` takes back the latest change, `flag app hold` places a hold and `flag app resume` releases it, and `flag app sync-events` writes the flag.stage-changed events that a stage change missed, `flag app stage-record` records a stage's verdict and counts, and `flag app notices` mirrors the open return notices of one app onto its rollout ticket, and `flag app follow` returns a flag that has an open notice, writes its would return comment and opens a 7 day ticket through gh",
  operand: "command",
  options: {
    app: "string",
    flag: "string",
    lane: "string",
    "hold-id": "string",
    source: "string",
    owner: "string",
    "safety-pattern": "string",
    "expires-on": "string",
    digest: "string",
    reason: "string",
    "ends-at": "string",
    "base-revision": "string",
    "to-stage": "string",
    "stage-record-id": "string",
    "change-id": "string",
    stage: "string",
    verdict: "string",
    "record-source": "string",
    reference: "string",
    "treated-users": "string",
    "treated-bad-users": "string",
    "control-users": "string",
    "control-bad-users": "string",
    "evaluation-errors": "string",
    "rollout-ticket": "string",
    "series-file": "string",
  },
  run: (context) => runFlagApp(context),
};

export const SUBCOMMANDS: Record<
  string,
  (context: CommandContext) => Promise<number>
> = {
  status: runStatus,
  declare: runDeclare,
  audience: runAudience,
  advance: runAdvance,
  return: runReturn,
  restore: runRestore,
  undo: runUndo,
  hold: runHold,
  resume: runResume,
  "hold-sync": runHoldSync,
  retry: runRetry,
  "sync-events": runSyncEvents,
  "stage-record": runStageRecord,
  notices: runNotices,
  follow: runFollow,
};

function commandNames(): string {
  const names = Object.keys(SUBCOMMANDS).map((name) => `\`${name}\``);
  return new Intl.ListFormat("en-GB", {
    style: "long",
    type: "conjunction",
  }).format(names);
}

async function runFlagApp(context: CommandContext): Promise<number> {
  const { deps, operand } = context;
  if (operand === undefined) {
    deps.stderr(
      `Name the flag app command. The commands are ${commandNames()}. Run \`harness flag app --help\` to see the commands.\n`,
    );
    return FAILED;
  }
  const run = Object.hasOwn(SUBCOMMANDS, operand)
    ? SUBCOMMANDS[operand]
    : undefined;
  if (run === undefined) {
    deps.stderr(
      `No flag app command named "${operand}". Run \`harness flag app --help\` to see the commands.\n`,
    );
    return FAILED;
  }
  return run(context);
}

async function runStatus(context: CommandContext): Promise<number> {
  const { deps } = context;
  const app = optionOf(context, "app");
  if (app === undefined) {
    deps.stderr(`Missing --app. ${STATUS_USAGE}\n`);
    return FAILED;
  }
  const flag = optionOf(context, "flag");
  if (flag === undefined) {
    deps.stderr(`Missing --flag. ${STATUS_USAGE}\n`);
    return FAILED;
  }
  const problem = settingProblem(deps.env);
  if (problem !== undefined) {
    deps.stderr(`${problem}\n`);
    return FAILED;
  }
  return printOutcome(
    context,
    await flagAppClient(connectionOf(deps.env)).read(app, flag),
  );
}

async function runDeclare(context: CommandContext): Promise<number> {
  const { deps } = context;
  const call = declareCallOf((key) => optionOf(context, key));
  if ("problem" in call) {
    deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  return sendCall(context, call);
}

async function runAudience(context: CommandContext): Promise<number> {
  const { deps } = context;
  const subject = (await deps.stdin()).trim();
  const call = audienceCallOf((key) => optionOf(context, key), subject);
  if ("problem" in call) {
    deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  const problem = settingProblem(deps.env);
  if (problem !== undefined) {
    deps.stderr(`${problem}\n`);
    return FAILED;
  }
  const outcome = await flagAppClient(connectionOf(deps.env)).write(
    call.route,
    call.body,
  );
  if (!outcome.ok) {
    return printRefusal(context, outcome.refusal);
  }
  const ref = subjectRefOf(outcome.body);
  if (ref === undefined) {
    deps.stderr(
      "The flag service answered without a subject_ref, so nothing is printed. Check the audience call of the flag service, then run the command again.\n",
    );
    return FAILED;
  }
  deps.stdout(`${JSON.stringify({ subject_ref: ref })}\n`);
  return 0;
}

async function runAdvance(context: CommandContext): Promise<number> {
  const call = advanceCallOf((key) => optionOf(context, key));
  if ("problem" in call) {
    context.deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  return sendCall(context, call, recordStageEvent);
}

async function runReturn(context: CommandContext): Promise<number> {
  const call = returnCallOf((key) => optionOf(context, key));
  if ("problem" in call) {
    context.deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  return sendCall(context, call, recordStageEvent);
}

async function runRetry(context: CommandContext): Promise<number> {
  const call = retryCallOf((key) => optionOf(context, key));
  if ("problem" in call) {
    context.deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  return sendCall(context, call, recordStageEvent);
}

async function runHold(context: CommandContext): Promise<number> {
  const call = holdCallOf((key) => optionOf(context, key));
  if ("problem" in call) {
    context.deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  return sendCall(context, call);
}

async function runResume(context: CommandContext): Promise<number> {
  const call = resumeCallOf((key) => optionOf(context, key));
  if ("problem" in call) {
    context.deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  return sendCall(context, call);
}
