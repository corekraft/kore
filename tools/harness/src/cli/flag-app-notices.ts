import type { CommandContext } from "../runtime/index.js";
import {
  mirrorReturnNotice,
  rolloutGhOf,
  type ReturnNotice,
} from "../flag/index.js";
import { flagAppClient } from "./flag-app-client.js";
import { CommentAuthorError, rolloutGhFor } from "./rollout-gh-reads.js";
import {
  connectionOf,
  FAILED,
  optionOf,
  printRefusal,
  settingProblem,
} from "./flag-app-support.js";

const USAGE =
  "Usage: harness flag app notices, with the app name and the rollout ticket number.";
const REPO = "corekraft/kore";
const NOT_MIRRORED =
  "so nothing is mirrored. Check the return-notices answer of the flag service, then run the command again.";

export async function runNotices(context: CommandContext): Promise<number> {
  const { deps } = context;
  const app = optionOf(context, "app");
  if (app === undefined) {
    return fail(context, `Missing --app. ${USAGE}`);
  }
  const text = optionOf(context, "rollout-ticket");
  if (text === undefined) {
    return fail(context, `Missing --rollout-ticket. ${USAGE}`);
  }
  const ticket = ticketOf(text);
  if (ticket === undefined) {
    return fail(
      context,
      `--rollout-ticket must be a whole number above 0, such as 7. ${USAGE}`,
    );
  }
  const problem = settingProblem(deps.env);
  if (problem !== undefined) {
    return fail(context, problem);
  }
  const outcome = await flagAppClient(connectionOf(deps.env)).notices(app);
  if (!outcome.ok) {
    return printRefusal(context, outcome.refusal);
  }
  const notices = noticesOf(outcome.body);
  if (typeof notices === "string") {
    return fail(context, notices);
  }
  return mirrorAll(context, ticket, notices);
}

function fail(context: CommandContext, message: string): number {
  context.deps.stderr(`${message}\n`);
  return FAILED;
}

async function mirrorAll(
  context: CommandContext,
  ticket: number,
  notices: ReturnNotice[],
): Promise<number> {
  const found = await rolloutGhFor(context, REPO);
  if ("error" in found) {
    return fail(context, found.error);
  }
  const gh = markedGh(found.value);
  for (const notice of notices) {
    const head = {
      flag: notice.flag,
      stage: notice.stage,
      record_id: notice.record_id,
    };
    try {
      const written = await mirrorReturnNotice(notice, ticket, gh);
      const line =
        written === undefined
          ? { ...head, mirror: "present" }
          : { ...head, mirror: "commented", url: written.url };
      context.deps.stdout(`${JSON.stringify(line)}\n`);
    } catch (error) {
      if (error instanceof CommentAuthorError) {
        return fail(
          context,
          `Return notice ${notice.flag} ${notice.stage} ${notice.record_id} is not mirrored: ${error.message}`,
        );
      }
      if (!(error instanceof GhFailure)) {
        throw error;
      }
      return fail(
        context,
        `gh failed for notice ${notice.flag} ${notice.stage} ${notice.record_id}: ${error.message}`,
      );
    }
  }
  return 0;
}

class GhFailure extends Error {}

async function marked<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (error instanceof CommentAuthorError) {
      throw error;
    }
    throw new GhFailure(
      error instanceof Error ? error.message : String(error),
      {
        cause: error,
      },
    );
  }
}

function markedGh(gh: ReturnType<typeof rolloutGhOf>) {
  return {
    listComments: (ticket: number) => marked(gh.listComments(ticket)),
    createComment: (ticket: number, body: string) =>
      marked(gh.createComment(ticket, body)),
  };
}

function ticketOf(text: string): number | undefined {
  const ticket = Number(text);
  return /^\d+$/.test(text) && Number.isSafeInteger(ticket) && ticket >= 1
    ? ticket
    : undefined;
}

function noticesOf(body: unknown): ReturnNotice[] | string {
  const rows = isRecord(body) ? body["notices"] : undefined;
  if (!Array.isArray(rows)) {
    return `The flag service answered without a notices list, ${NOT_MIRRORED}`;
  }
  const notices: ReturnNotice[] = [];
  for (const row of rows) {
    const notice = noticeOf(row);
    if (typeof notice === "string") {
      return notice;
    }
    notices.push(notice);
  }
  return notices;
}

function noticeOf(row: unknown): ReturnNotice | string {
  const fields = isRecord(row) ? row : {};
  const { flag, stage, record_id, opened_at } = fields;
  if (typeof flag !== "string") {
    return badField("flag");
  }
  if (!isWholeNumber(stage)) {
    return badField("stage");
  }
  if (!isWholeNumber(record_id)) {
    return badField("record_id");
  }
  if (typeof opened_at !== "string") {
    return badField("opened_at");
  }
  return { flag, stage, record_id, opened_at };
}

function badField(field: string): string {
  return `The flag service answered a return notice whose "${field}" is not as expected, ${NOT_MIRRORED}`;
}

function isWholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
