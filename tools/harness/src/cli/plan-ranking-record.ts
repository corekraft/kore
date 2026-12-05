import { join } from "node:path";
import { OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import {
  RANKING_PATH,
  RANKING_RECORD_COMMAND,
  RankingError,
  RankingRecordError,
  applyReply,
  findRankingItem,
  ownerReplyTo,
  rankingText,
  refusalBodyOf,
  refusalMarkerOf,
  type Ranking,
  type RecordedComment,
} from "../plan/index.js";
import {
  CommandError,
  type Command,
  type CliDeps,
  type CommandContext,
} from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { ownerLogin } from "./poll-helpers.js";
import {
  authoredCommentsOf,
  ownerIssueOf,
  rankingOf,
  succeeded,
} from "./plan-ranking-ask.js";
import { rankingRecordHelp } from "./plan-ranking-record-help.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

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

async function commentsOf(
  context: CommandContext,
  root: string,
  number: string,
  repo: string,
): Promise<RecordedComment[]> {
  const authored = await authoredCommentsOf(context, repo, Number(number));
  if ("error" in authored) {
    throw new CommandError(authored.error);
  }
  if (authored.value !== undefined) {
    return authored.value.map(({ id, login, body }) => ({ id, login, body }));
  }
  const done = await context.deps.runner.run(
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

function replyOf(
  comments: readonly RecordedComment[],
  owner: string,
  file: string,
): { reply: RecordedComment } | { reason: string } {
  let item: RecordedComment | undefined;
  try {
    item = findRankingItem(comments);
  } catch (error) {
    if (error instanceof RankingRecordError) {
      throw new CommandError(error.message);
    }
    throw error;
  }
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
  return { reply };
}

async function refuse(
  ctx: RefusalContext,
  reply: RecordedComment,
  problem: string,
): Promise<void> {
  const { deps, root, issue, comments } = ctx;
  if (comments.some((c) => c.body.includes(refusalMarkerOf(reply.id)))) {
    return;
  }
  const signed = signedBody(
    deps.env,
    RANKING_RECORD_COMMAND,
    refusalBodyOf(reply, problem),
  );
  if ("error" in signed) {
    throw new CommandError(signed.error);
  }
  const done = await deps.runner.run(
    "gh",
    [
      "issue",
      "comment",
      issue.number,
      "--repo",
      issue.repo,
      "--body-file",
      "-",
    ],
    { cwd: root, input: signed.body },
  );
  succeeded(done, `gh issue comment failed for issue #${issue.number}`);
}

interface RefusalContext {
  readonly deps: CliDeps;
  readonly root: string;
  readonly issue: { readonly number: string; readonly repo: string };
  readonly comments: readonly RecordedComment[];
}

async function rankingOfReply(
  ctx: RefusalContext,
  reply: RecordedComment,
  base: Ranking,
): Promise<Ranking> {
  try {
    return applyReply(reply.body, base);
  } catch (error) {
    if (error instanceof RankingRecordError) {
      await refuse(ctx, reply, error.message);
      throw new CommandError(error.message);
    }
    throw error;
  }
}

function checkedTextOf(ranking: Ranking): string {
  try {
    return rankingText(ranking);
  } catch (error) {
    if (error instanceof RankingError) {
      throw new CommandError(error.message);
    }
    throw error;
  }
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
      `Wrote the ranking to ${outcome.path} from the owner's reply. Next: commit docs/domains/ranking.yaml in a worktree and open it with harness pr open, then harness pr evidence.\n`,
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
    const comments = await commentsOf(context, root, issue.number, issue.repo);
    const found = replyOf(comments, owner, file);
    if ("reason" in found) {
      report(context, { action: "none", reason: found.reason });
      return 0;
    }
    const ranking = await rankingOfReply(
      { deps, root, issue, comments },
      found.reply,
      base,
    );
    const path = join(root, RANKING_PATH);
    await deps.fs.writeFile(path, checkedTextOf(ranking));
    report(context, { action: "written", path });
    return 0;
  },
};
