import type { CommandContext } from "../runtime/index.js";
import { FAILED, sendCall } from "./flag-app-support.js";
import { returnCallOf } from "./flag-app-stage.js";
import { recordStageEvent } from "./flag-app-stage-event.js";

export interface ReturnOptions {
  app: string;
  flag: string;
  reason: string;
  "base-revision": number;
  "to-stage": number;
  "stage-record-id": number;
}

export type ReturnCallOutcome =
  | { status: "returned"; overdue: boolean }
  | { status: "return-failed"; exitCode: number; overdue: boolean };

export type FollowAction =
  | { kind: "return"; flag: string; stage: number; outcome: ReturnCallOutcome }
  | {
      kind: "would-return";
      flag: string;
      stage: number;
      url: string | undefined;
    }
  | {
      kind: "stage-clock";
      flag: string;
      stage: number;
      url: string | undefined;
    };

export function returnRunnerOf(
  context: CommandContext,
): (options: ReturnOptions) => Promise<number> {
  const quiet: CommandContext = {
    ...context,
    deps: { ...context.deps, stdout: () => undefined },
  };
  return async (options) => {
    const call = returnCallOf((key) =>
      String(options[key as keyof ReturnOptions]),
    );
    if ("problem" in call) {
      context.deps.stderr(`${call.problem}\n`);
      return FAILED;
    }
    return sendCall(quiet, call, recordStageEvent);
  };
}

export function actionLineOf(action: FollowAction): string {
  return `${JSON.stringify(fieldsOf(action))}\n`;
}

function fieldsOf(action: FollowAction): Record<string, unknown> {
  const head = { action: action.kind, flag: action.flag, stage: action.stage };
  if (action.kind === "return") {
    const { outcome } = action;
    return outcome.status === "returned"
      ? { ...head, result: outcome.status, overdue: outcome.overdue }
      : {
          ...head,
          result: outcome.status,
          code: outcome.exitCode,
          overdue: outcome.overdue,
        };
  }
  const present = action.kind === "would-return" ? "present" : "none";
  const made = action.kind === "would-return" ? "written" : "opened";
  return action.url === undefined
    ? { ...head, result: present }
    : { ...head, result: made, url: action.url };
}
