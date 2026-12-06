import { JudgeError, readPr, type PrView } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import {
  openJudgeLedger,
  repoOf,
  type RepositoryMode,
} from "./judge-shared.js";

export interface ReviewIo {
  view(pr: number): Promise<PrView>;
  comment(pr: number, body: string): Promise<string>;
  record(
    pr: number,
    head: string,
    count: number,
    rules: readonly string[],
  ): Promise<void>;
}

export async function ghReviewIo(
  context: CommandContext,
  mode: RepositoryMode = "platform",
): Promise<ReviewIo> {
  const root = await context.deps.root();
  const repo = await repoOf(context);
  return {
    view: (pr) => readPr(context, root, repo, pr),
    comment: async (pr, body) => {
      const done = await context.deps.runner.run(
        "gh",
        ["pr", "comment", String(pr), "--repo", repo, "--body", body],
        { cwd: root },
      );
      if (done.code !== 0) {
        throw new JudgeError(
          `gh pr comment failed for PR #${pr}: ${done.stderr.trim()}. Check \`gh auth status\` and the PR number, then rerun \`harness review post ${pr}\`.`,
        );
      }
      return done.stdout.trim();
    },
    record: async (pr, head, count, rules) => {
      if (mode === "app") {
        return;
      }
      const ledger = await openJudgeLedger(context);
      const event = await ledger.record({
        source: "claude",
        kind: "review.run",
        occurredAt: context.deps.clock.now().toISOString(),
        number: pr,
        label: `posted:${head}`,
        stage: "review",
        findings: count,
        ...(rules.length === 0 ? {} : { rules: rules.join(",") }),
      });
      if (!event.ok) {
        throw new JudgeError(
          `The verdict on PR #${pr} is posted, but its review.run event was rejected: ${event.message} Fix the ledger and record the event by hand with \`harness ledger record\`; rerunning \`review post\` posts nothing and records nothing.`,
        );
      }
    },
  };
}
