import {
  BranchReview,
  JudgeError,
  MAX_REVIEW_RUNS,
  ReviewRun,
  type ReviewRunResult,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { senderFrom } from "../sender/index.js";
import { failed, prNumber } from "./judge-shared.js";
import { targetOf } from "./judge-target.js";
import { branchReviewPorts, sessionReviewPorts } from "./review-run-io.js";

const USAGE =
  "Run `harness review run <pr> [--repo owner/name] [--json]` or `harness review run --branch <ref> [--json]` or `harness review run --worktree <path> [--json]`.";

function summaryOf(done: ReviewRunResult): string {
  const after = done.runs > 1 ? ` after ${done.runs} reviews` : "";
  return done.posted
    ? `PR #${done.pr}: principles-review verdict posted for head ${done.head}${after}\n`
    : `PR #${done.pr}: the verdict for head ${done.head} was already posted; nothing posted${after}\n`;
}

export async function reviewRunRun(context: CommandContext): Promise<number> {
  try {
    const branch = context.options["branch"];
    const worktree = context.options["worktree"];
    const repo = context.options["repo"];
    if (branch !== undefined || worktree !== undefined) {
      if (
        context.operand !== undefined ||
        (branch !== undefined && worktree !== undefined) ||
        repo !== undefined
      ) {
        throw new JudgeError(USAGE);
      }
      const done = await new BranchReview(
        await branchReviewPorts(
          context,
          typeof branch === "string" ? branch : "HEAD",
          typeof worktree === "string" ? worktree : undefined,
        ),
      ).run();
      context.deps.stdout(
        context.json
          ? `${JSON.stringify(done)}\n`
          : `Branch head ${done.head}: principles-review ${done.verdict}\n${done.findings.map((finding) => `${finding}\n`).join("")}`,
      );
      return 0;
    }
    const pr = prNumber(context.operand, USAGE);
    const sender = senderFrom(context.deps.env, "review run");
    if ("error" in sender) {
      throw new JudgeError(sender.error);
    }
    const target = repo === undefined ? undefined : await targetOf(context);
    const done = await new ReviewRun(
      await sessionReviewPorts(context, target?.mode),
      MAX_REVIEW_RUNS,
      target?.mode === "app" ? target.repo : undefined,
    ).run(pr, sender);
    context.deps.stdout(
      context.json ? `${JSON.stringify(done)}\n` : summaryOf(done),
    );
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}
