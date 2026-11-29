// `plan ranking-record --ranking <file>`: reads the owner's reply to the ranking item that `plan ranking-ask` posted,
// and writes the ranking file from it, through the schema check (plan 18 Step 6, #2225). It lists the owner-items
// issue's comments with read-only gh calls and writes one file in the checkout. It posts nothing and records no
// ledger event; silence, a tagged reply and an agent's reply all leave the file as it is.

import { join } from "node:path";
import { OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import {
  RANKING_PATH,
  RankingError,
  RankingRecordError,
  applyReply,
  findRankingItem,
  ownerReplyTo,
  rankingText,
  type Ranking,
  type RecordedComment,
} from "../plan/index.js";
import {
  CommandError,
  type Command,
  type CommandContext,
  type CliDeps,
} from "../runtime/index.js";
import { ownerLogin } from "./poll-helpers.js";
import { ownerIssueOf, rankingOf, succeeded } from "./plan-ranking-ask.js";
import { rankingRecordHelp } from "./plan-ranking-record-help.js";

/** Whether a parsed JSON value is an object, so its fields can be read by name. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** One comment's id, author login and body from its JSON line, or undefined when a field is missing. */
function parseComment(line: string): RecordedComment | undefined {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!isRecord(value)) {
    return undefined;
  }
  const id = value["id"];
  const body = value["body"];
  const user = value["user"];
  const login = isRecord(user) ? user["login"] : undefined;
  if (
    typeof id !== "number" ||
    typeof login !== "string" ||
    typeof body !== "string"
  ) {
    return undefined;
  }
  return { id, login, body };
}

/** The owner-items issue's comments, read with one read-only gh call; each is its id, its author's login and its body. */
async function commentsOf(
  deps: CliDeps,
  root: string,
  number: string,
  repo: string,
): Promise<RecordedComment[]> {
  const done = await deps.runner.run(
    "gh",
    [
      "api",
      `repos/${repo}/issues/${number}/comments`,
      "--paginate",
      "--jq",
      ".[] | tojson",
    ],
    { cwd: root },
  );
  const stdout = succeeded(
    done,
    `gh api failed to read the comments on #${number}`,
  );
  return stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => {
      const parsed = parseComment(line);
      if (parsed === undefined) {
        throw new CommandError(
          `gh returned a comment on #${number} that is not readable ("${line.slice(0, 80)}"); rerun the command.`,
        );
      }
      return parsed;
    });
}

type Outcome =
  | { readonly action: "written"; readonly path: string }
  | { readonly action: "none"; readonly reason: string };

/**
 * The ranking text the owner's reply sets, or the reason nothing is to be written: silence, or a reply the owner's
 * window skips. A missing item, an invalid reply and a failed schema check are refusals, thrown with nothing written.
 */
function replyTextOf(
  comments: readonly RecordedComment[],
  owner: string,
  base: Ranking,
  file: string,
): { text: string } | { reason: string } {
  const item = findRankingItem(comments);
  if (item === undefined) {
    throw new CommandError(
      `no ranking item on #${OWNER_ITEMS_ISSUE}; run \`harness plan ranking-ask --ranking ${file}\` first, then reply to it. Nothing was written.`,
    );
  }
  const reply = ownerReplyTo(item, comments, owner);
  if (reply === undefined) {
    return {
      reason: `No reply from the owner to the ranking item on #${OWNER_ITEMS_ISSUE} yet; nothing was written.`,
    };
  }
  return { text: rankingText(applyReply(reply.body, base)) };
}

function report({ json, deps }: CommandContext, outcome: Outcome): void {
  if (json) {
    deps.stdout(
      `${JSON.stringify({ issue: OWNER_ITEMS_ISSUE, ...outcome })}\n`,
    );
    return;
  }
  if (outcome.action === "written") {
    deps.stdout(
      `Wrote the ranking to ${outcome.path} from the owner's reply. Open the PR with that file: harness pr open, then harness pr evidence.\n`,
    );
    return;
  }
  deps.stdout(`${outcome.reason}\n`);
}

export const rankingRecordCommand: Command = {
  summary:
    "write the ranking file from the owner's reply to the ranking item (#2225)",
  options: { ranking: "string" },
  help: rankingRecordHelp,
  async run(context) {
    const { options, deps } = context;
    const file =
      typeof options.ranking === "string" ? options.ranking.trim() : "";
    if (file === "") {
      throw new CommandError(
        "Missing --ranking; run `harness plan ranking-record --ranking <file>`.",
      );
    }
    const base = await rankingOf(deps, file);
    const root = await deps.root();
    const issue = await ownerIssueOf(deps, root);
    const owner = await ownerLogin(context, issue.repo);
    if (typeof owner !== "string") {
      throw new CommandError(owner.error);
    }
    const comments = await commentsOf(deps, root, issue.number, issue.repo);
    try {
      const found = replyTextOf(comments, owner, base, file);
      if ("reason" in found) {
        report(context, { action: "none", reason: found.reason });
        return 0;
      }
      const path = join(root, RANKING_PATH);
      await deps.fs.writeFile(path, found.text);
      report(context, { action: "written", path });
      return 0;
    } catch (error) {
      if (
        error instanceof RankingRecordError ||
        error instanceof RankingError
      ) {
        throw new CommandError(error.message);
      }
      throw error;
    }
  },
};
