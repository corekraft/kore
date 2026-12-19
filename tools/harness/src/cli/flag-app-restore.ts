import type { CommandContext } from "../runtime/index.js";
import { flagPath, type FlagAppWrite } from "./flag-app-client.js";
import { FAILED, optionOf, sendCall } from "./flag-app-support.js";
import { recordStageEvent } from "./flag-app-stage-event.js";

const RESTORE_USAGE =
  "Run `harness flag app restore --app <app> --flag <flag> --to-stage <stage> --base-revision <revision> --reason <reason>`.";

interface RestoreBody {
  reason: string;
  base_revision: number;
  to_stage: number;
}

type RestoreCall =
  { route: FlagAppWrite; body: RestoreBody } | { problem: string };

export async function runRestore(context: CommandContext): Promise<number> {
  const call = restoreCallOf((key) => optionOf(context, key));
  if ("problem" in call) {
    context.deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  return sendCall(context, call, recordStageEvent);
}

function restoreCallOf(read: (key: string) => string | undefined): RestoreCall {
  const app = read("app");
  if (app === undefined) {
    return { problem: problemOf("app") };
  }
  const flag = read("flag");
  if (flag === undefined) {
    return { problem: problemOf("flag") };
  }
  const toStage = read("to-stage");
  if (toStage === undefined) {
    return { problem: problemOf("to-stage") };
  }
  const baseRevision = read("base-revision");
  if (baseRevision === undefined) {
    return { problem: problemOf("base-revision") };
  }
  const reason = read("reason");
  if (reason === undefined) {
    return { problem: problemOf("reason") };
  }
  if (!isWholeNumber(toStage)) {
    return { problem: wholeNumberProblem("to-stage", "2") };
  }
  if (!isWholeNumber(baseRevision)) {
    return { problem: wholeNumberProblem("base-revision", "7") };
  }
  return {
    route: { method: "POST", path: `${flagPath(app, flag)}/restore` },
    body: {
      reason,
      base_revision: Number(baseRevision),
      to_stage: Number(toStage),
    },
  };
}

function isWholeNumber(value: string): boolean {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value));
}

function problemOf(name: string): string {
  return `Missing --${name}. ${RESTORE_USAGE}`;
}

function wholeNumberProblem(name: string, example: string): string {
  return `--${name} must be a whole number, such as ${example}. ${RESTORE_USAGE}`;
}
