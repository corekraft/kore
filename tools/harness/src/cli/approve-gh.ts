import { ApproveError } from "../approve/index.js";
import { markerAuthorsOn } from "../decision/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";
import { trustedIssueComments } from "./marker-author-reads.js";
import { repoOf } from "./judge-shared.js";
import { markerTrustOf } from "./poll-helpers.js";

export { MARKER_AUTHORS_HELP } from "../marker-author/index.js";

const APPROVED = "ready-for-agent";

export interface IssueIo {
  labels(issue: number): Promise<string[]>;
  comments(issue: number): Promise<string[]>;
  comment(issue: number, body: string): Promise<void>;
  label(issue: number): Promise<void>;
}

export function ghIssueIo(runner: Runner, repo: string, cwd: string): IssueIo {
  const gh = async (verb: string, issue: number, rest: string[]) => {
    const done = await runner.run(
      "gh",
      ["issue", verb, String(issue), "--repo", repo, ...rest],
      { cwd },
    );
    if (done.code !== 0) {
      throw new ApproveError(
        `gh issue ${verb} failed for issue #${issue}: ${done.stderr.trim()}. Check \`gh auth status\` and the issue number, then rerun \`harness approve\`.`,
      );
    }
    return done.stdout;
  };
  const names = async (issue: number, field: "labels" | "comments") => {
    const text = await gh("view", issue, ["--json", field]);
    try {
      const rows = (JSON.parse(text) as Record<string, unknown>)[field];
      const key = field === "labels" ? "name" : "body";
      if (Array.isArray(rows)) {
        return rows.map((row) => String((row as Record<string, unknown>)[key]));
      }
    } catch {}
    throw new ApproveError(
      `gh returned unreadable ${field} for issue #${issue}; rerun \`harness approve\`.`,
    );
  };
  return {
    labels: (issue) => names(issue, "labels"),
    comments: (issue) => names(issue, "comments"),
    comment: async (issue, body) => {
      await gh("comment", issue, ["--body", body]);
    },
    label: async (issue) => {
      await gh("edit", issue, ["--add-label", APPROVED]);
    },
  };
}

export async function openIssueIo(context: CommandContext): Promise<IssueIo> {
  const repo = await repoOf(context);
  const root = await context.deps.root();
  const io = ghIssueIo(context.deps.runner, repo, root);
  return {
    ...io,
    async comments(issue) {
      const trust = await markerTrustOf(
        context,
        (await markerAuthorsOn(context.deps.fs, root)) === true,
      );
      if ("error" in trust) {
        throw new ApproveError(trust.error);
      }
      if (trust.value === undefined) {
        return io.comments(issue);
      }
      const read = await trustedIssueComments(
        context,
        repo,
        issue,
        trust.value,
      );
      if ("error" in read) {
        throw new ApproveError(
          `gh could not read the comments on issue #${issue}, so the approval dedupe cannot tell what is already posted: ${read.error} Check the issue on GitHub, then rerun \`harness approve\`.`,
        );
      }
      return read.value.map((comment) => comment.body);
    },
  };
}
