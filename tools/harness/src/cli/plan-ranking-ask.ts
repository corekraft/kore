// `plan ranking-ask --ranking <file>`: posts the product ranking to the owner as one decision item on the
// owner-items issue (#1923), or updates the item it posted before (plan 18 Step 6). It reads the ranking
// file and the issue's comments and writes one comment through gh; it writes no file and records no
// ledger event. The item never defaults on silence, so nothing here reads an answer back.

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

/** The fix every failed gh call names, so a rerun after it is the next step. */
function ghFailure(what: string, stderr: string): string {
  return `${what}: ${stderr.trim()}. Check \`gh auth status\`, then rerun the same command.`;
}

/** A gh call's stdout when it exited zero; otherwise the named failure with gh's cause and the fix. */
export function succeeded(
  done: { code: number; stdout: string; stderr: string },
  what: string,
): string {
  if (done.code !== 0) {
    throw new CommandError(ghFailure(what, done.stderr));
  }
  return done.stdout;
}

/** The comment ids the owner-items issue holds with the marker, read from gh's JSON output one per line. */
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

/** The gh-backed ports on one issue, each call run in the checkout and never naming a current repository. */
function portsOf(
  deps: CliDeps,
  root: string,
  issue: { number: string; repo: string },
): RankingAskPorts {
  const gh = (args: readonly string[], input?: string) =>
    deps.runner.run("gh", args, {
      cwd: root,
      ...(input === undefined ? {} : { input }),
    });
  const { number, repo } = issue;
  return {
    env: deps.env,
    async existing() {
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

/** The ranking file read and parsed; a missing or invalid one is refused with its fix. */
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

/** The owner-items issue's number and repository, as gh reports them from the checkout. */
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
      const asked = await askRanking(portsOf(deps, root, issue), ranking);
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
