import type { CommandContext } from "../runtime/index.js";
import {
  mirrorReturnNotice,
  rolloutGhOf,
  type ReturnNotice,
} from "../flag/index.js";
import { flagAppClient } from "./flag-app-client.js";
import {
  connectionOf,
  FAILED,
  optionOf,
  printRefusal,
  settingProblem,
} from "./flag-app-support.js";

const NOTICES_USAGE =
  "Run `harness flag app notices --app <app> --rollout-ticket <n>`.";
const REPO = "corekraft/kore";
const NOT_MIRRORED =
  "so nothing is mirrored. Check the return-notices answer of the flag service, then run the command again.";

type NoticesCall = { app: string; ticket: number } | { problem: string };
type NoticesRead = { notices: ReturnNotice[] } | { problem: string };

export async function runNotices(context: CommandContext): Promise<number> {
  const { deps } = context;
  const call = noticesCallOf((key) => optionOf(context, key));
  if ("problem" in call) {
    deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  const problem = settingProblem(deps.env);
  if (problem !== undefined) {
    deps.stderr(`${problem}\n`);
    return FAILED;
  }
  const outcome = await flagAppClient(connectionOf(deps.env)).notices(call.app);
  if (!outcome.ok) {
    return printRefusal(context, outcome.refusal);
  }
  const read = noticesOf(outcome.body);
  if ("problem" in read) {
    deps.stderr(`${read.problem}\n`);
    return FAILED;
  }
  return mirrorAll(context, call.ticket, read.notices);
}

function noticesCallOf(read: (key: string) => string | undefined): NoticesCall {
  const app = read("app");
  if (app === undefined) {
    return { problem: `Missing --app. ${NOTICES_USAGE}` };
  }
  const text = read("rollout-ticket");
  if (text === undefined) {
    return { problem: `Missing --rollout-ticket. ${NOTICES_USAGE}` };
  }
  const ticket = ticketOf(text);
  if (ticket === undefined) {
    return {
      problem: `--rollout-ticket must be a whole number above 0, such as 7. ${NOTICES_USAGE}`,
    };
  }
  return { app, ticket };
}

async function mirrorAll(
  context: CommandContext,
  ticket: number,
  notices: ReturnNotice[],
): Promise<number> {
  const { deps } = context;
  const gh = rolloutGhOf(deps.runner, REPO);
  for (const notice of notices) {
    try {
      const written = await mirrorReturnNotice(notice, ticket, gh);
      deps.stdout(`${JSON.stringify(lineOf(notice, written))}\n`);
    } catch (error) {
      deps.stderr(
        `gh failed for notice ${notice.flag} ${notice.stage} ${notice.record_id}: ${messageOf(error)}\n`,
      );
      return FAILED;
    }
  }
  return 0;
}

function lineOf(
  notice: ReturnNotice,
  written: { url: string } | undefined,
): Record<string, string | number> {
  const fields = {
    flag: notice.flag,
    stage: notice.stage,
    record_id: notice.record_id,
  };
  return written === undefined
    ? { ...fields, mirror: "present" }
    : { ...fields, mirror: "commented", url: written.url };
}

function ticketOf(text: string): number | undefined {
  if (!/^\d+$/.test(text)) {
    return undefined;
  }
  const ticket = Number(text);
  return Number.isSafeInteger(ticket) && ticket >= 1 ? ticket : undefined;
}

function noticesOf(body: unknown): NoticesRead {
  if (!isRecord(body) || !Array.isArray(body["notices"])) {
    return {
      problem: `The flag service answered without a notices list, ${NOT_MIRRORED}`,
    };
  }
  const notices: ReturnNotice[] = [];
  for (const row of body["notices"]) {
    const notice = noticeOf(row);
    if ("field" in notice) {
      return {
        problem: `The flag service answered a return notice whose "${notice.field}" is not as expected, ${NOT_MIRRORED}`,
      };
    }
    notices.push(notice);
  }
  return { notices };
}

function noticeOf(row: unknown): ReturnNotice | { field: string } {
  if (!isRecord(row)) {
    return { field: "notice" };
  }
  const flag = row["flag"];
  const stage = row["stage"];
  const recordId = row["record_id"];
  const openedAt = row["opened_at"];
  if (typeof flag !== "string") {
    return { field: "flag" };
  }
  if (!isWholeNumber(stage)) {
    return { field: "stage" };
  }
  if (!isWholeNumber(recordId)) {
    return { field: "record_id" };
  }
  if (typeof openedAt !== "string") {
    return { field: "opened_at" };
  }
  return { flag, stage, record_id: recordId, opened_at: openedAt };
}

function isWholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
