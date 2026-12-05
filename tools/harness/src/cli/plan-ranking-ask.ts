import { resolve } from "node:path";
import { IdeaError, numberedIssue } from "../idea/index.js";
import { OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import {
  RANKING_ITEM_MARKER,
  RankingAskError,
  RankingError,
  askRanking,
  parseRanking,
  type RankingAskPorts,
  type RankingAsked,
} from "../plan/index.js";
import {
  CommandError,
  type CliDeps,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import { rankingAskHelp } from "./plan-ranking-ask-help.js";

import { authoredCommentsOf } from "./authored-comments.js";

export { authoredCommentsOf };

function ghFailure(what: string, stderr: string): string {
  return `${what}: ${stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`;
}

export function succeeded(
  done: { code: number; stdout: string; stderr: string },
  what: string,
): string {
  if (done.code !== 0) {
    throw new CommandError(ghFailure(what, done.stderr));
  }
  return done.stdout;
}

function idsOf(stdout: string): number[] {
  return stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => {
      const id = Number(line);
      if (!Number.isInteger(id)) {
        throw new CommandError(
          `gh returned a comment id "${line}" that is not a number; rerun the command.`,
        );
      }
      return id;
    });
}

function portsOf(
  context: CommandContext,
  root: string,
  issue: { number: string; repo: string },
): RankingAskPorts {
  const { deps } = context;
  const gh = (args: readonly string[], input?: string) =>
    deps.runner.run("gh", args, {
      cwd: root,
      ...(input === undefined ? {} : { input }),
    });
  const { number, repo } = issue;
  return {
    env: deps.env,
    async existing() {
      const authored = await authoredCommentsOf(context, repo, Number(number));
      if ("error" in authored) {
        throw new IdeaError(authored.error);
      }
      if (authored.value !== undefined) {
        return authored.value
          .filter((comment) => comment.body.includes(RANKING_ITEM_MARKER))
          .map((comment) => comment.id);
      }
      const done = await gh([
        "api",
        `repos/${repo}/issues/${number}/comments`,
        "--paginate",
        "--jq",
        `.[] | select(.body | contains("${RANKING_ITEM_MARKER}")) | .id`,
      ]);
      return idsOf(
        succeeded(done, `gh api failed to read the comments on #${number}`),
      );
    },
    async post(body) {
      const done = await gh(
        ["issue", "comment", number, "--repo", repo, "--body-file", "-"],
        body,
      );
      return succeeded(
        done,
        `gh issue comment failed for issue #${number}`,
      ).trim();
    },
    async update(id, body) {
      const done = await gh(
        [
          "api",
          "--method",
          "PATCH",
          `repos/${repo}/issues/comments/${id}`,
          "--input",
          "-",
          "--jq",
          ".html_url",
        ],
        JSON.stringify({ body }),
      );
      return succeeded(
        done,
        `gh api failed to update comment ${id} on #${number}`,
      ).trim();
    },
  };
}

export async function rankingOf(deps: CliDeps, file: string) {
  const path = resolve(deps.cwd, file);
  let text: string;
  try {
    text = await deps.fs.readFile(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new CommandError(
        `no ranking file at ${path}; write the ranking there in JSON-compatible YAML, with products and capabilities maps, then rerun.`,
      );
    }
    throw error;
  }
  try {
    return parseRanking(text, file);
  } catch (error) {
    if (error instanceof RankingError) {
      throw new CommandError(error.message);
    }
    throw error;
  }
}

export async function ownerIssueOf(deps: CliDeps, root: string) {
  try {
    return await numberedIssue(deps.runner, root, String(OWNER_ITEMS_ISSUE));
  } catch (error) {
    if (error instanceof IdeaError) {
      throw new CommandError(error.message);
    }
    throw error;
  }
}

function report({ json, deps }: CommandContext, asked: RankingAsked): void {
  if (json) {
    deps.stdout(
      `${JSON.stringify({ action: asked.action, issue: OWNER_ITEMS_ISSUE, url: asked.url })}\n`,
    );
    return;
  }
  const verb = asked.action === "posted" ? "Posted" : "Updated";
  deps.stdout(
    `${verb} the ranking item on #${OWNER_ITEMS_ISSUE}: ${asked.url}\n`,
  );
}

export const rankingAskCommand: Command = {
  summary:
    "post the product ranking to the owner's inbox (#1923) for an approve",
  options: { ranking: "string" },
  help: rankingAskHelp,
  async run(context) {
    const { options, deps } = context;
    const file =
      typeof options.ranking === "string" ? options.ranking.trim() : "";
    if (file === "") {
      throw new CommandError(
        "Missing --ranking; run `harness plan ranking-ask --ranking <file>`.",
      );
    }
    const ranking = await rankingOf(deps, file);
    const root = await deps.root();
    const issue = await ownerIssueOf(deps, root);
    try {
      const asked = await askRanking(portsOf(context, root, issue), ranking);
      report(context, asked);
      return 0;
    } catch (error) {
      if (error instanceof RankingAskError) {
        throw new CommandError(error.message);
      }
      throw error;
    }
  },
};
