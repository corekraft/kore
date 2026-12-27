import type { CommandContext } from "../runtime/index.js";
import { flagPath, type FlagAppWrite } from "./flag-app-client.js";
import { FAILED, optionOf, sendCall } from "./flag-app-support.js";
import { recordStageEvent } from "./flag-app-stage-event.js";

const UNDO_USAGE =
  "Run `harness flag app undo --app <app> --flag <flag> --reason <reason> --base-revision <revision> --change-id <change_id>`.";

interface UndoBody {
  reason: string;
  base_revision: number;
  change_id: number;
}

type UndoCall = { route: FlagAppWrite; body: UndoBody } | { problem: string };

type Reader = (key: string) => string | undefined;

export async function runUndo(context: CommandContext): Promise<number> {
  const call = undoCallOf((key) => optionOf(context, key));
  if ("problem" in call) {
    context.deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  return sendCall(context, call, recordStageEvent);
}

export function undoCallOf(read: Reader): UndoCall {
  const app = read("app");
  if (app === undefined) {
    return { problem: missingProblem("app") };
  }
  const flag = read("flag");
  if (flag === undefined) {
    return { problem: missingProblem("flag") };
  }
  const reason = read("reason");
  if (reason === undefined) {
    return { problem: missingProblem("reason") };
  }
  const baseRevision = read("base-revision");
  if (baseRevision === undefined) {
    return { problem: missingProblem("base-revision") };
  }
  const changeId = read("change-id");
  if (changeId === undefined) {
    return { problem: missingProblem("change-id") };
  }
  if (!isWholeNumber(baseRevision)) {
    return { problem: wholeNumberProblem("base-revision", "7") };
  }
  if (!isWholeNumber(changeId)) {
    return { problem: wholeNumberProblem("change-id", "42") };
  }
  return {
    route: { method: "POST", path: `${flagPath(app, flag)}/undo` },
    body: {
      reason,
      base_revision: Number(baseRevision),
      change_id: Number(changeId),
    },
  };
}

function isWholeNumber(value: string): boolean {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value));
}

function missingProblem(name: string): string {
  return `Missing --${name}. ${UNDO_USAGE}`;
}

function wholeNumberProblem(name: string, example: string): string {
  return `--${name} must be a whole number, such as ${example}. ${UNDO_USAGE}`;
}
