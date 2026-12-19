import type { FlagAppWrite } from "./flag-app-client.js";

const HOLD_USAGE =
  "Run `harness flag app hold --app <app> --reason <reason> [--flag <flag>] [--lane <lane>]`.";
const RESUME_USAGE =
  "Run `harness flag app resume --hold-id <id> --reason <reason>`.";

type Reader = (key: string) => string | undefined;

export interface HoldBody {
  app: string;
  reason: string;
  flag?: string;
  lane?: string;
}

export interface ResumeBody {
  reason: string;
}

export type HoldCall =
  { route: FlagAppWrite; body: HoldBody } | { problem: string };

export type ResumeCall =
  { route: FlagAppWrite; body: ResumeBody } | { problem: string };

export function holdCallOf(read: Reader): HoldCall {
  const app = read("app");
  if (app === undefined) {
    return { problem: problemOf("app", HOLD_USAGE) };
  }
  const reason = read("reason");
  if (reason === undefined) {
    return { problem: problemOf("reason", HOLD_USAGE) };
  }
  const body: HoldBody = { app, reason };
  const flag = read("flag");
  if (flag !== undefined) {
    body.flag = flag;
  }
  const lane = read("lane");
  if (lane !== undefined) {
    body.lane = lane;
  }
  return { route: { method: "POST", path: "/holds" }, body };
}

export function resumeCallOf(read: Reader): ResumeCall {
  const holdId = read("hold-id");
  if (holdId === undefined) {
    return { problem: problemOf("hold-id", RESUME_USAGE) };
  }
  const reason = read("reason");
  if (reason === undefined) {
    return { problem: problemOf("reason", RESUME_USAGE) };
  }
  if (!isWholeNumber(holdId)) {
    return {
      problem: `--hold-id must be a whole number, such as 7. ${RESUME_USAGE}`,
    };
  }
  return {
    route: { method: "DELETE", path: `/holds/${Number(holdId)}` },
    body: { reason },
  };
}

function isWholeNumber(value: string): boolean {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value));
}

function problemOf(name: string, usage: string): string {
  return `Missing --${name}. ${usage}`;
}
