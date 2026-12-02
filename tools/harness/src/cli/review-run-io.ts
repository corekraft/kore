import {
  JudgeError,
  type BranchReviewPorts,
  type PrView,
  type ReviewPorts,
} from "../judge/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext, RunResult } from "../runtime/index.js";
import {
  briefFlags,
  endOnHc,
  SessionRegistry,
  terminalsFor,
} from "../session/index.js";
import { reviewDeltaOn } from "./review-delta-flag.js";
import { openJudgeLedger } from "./judge-shared.js";
import { ghReviewIo } from "./review-gh.js";
import { settledReads } from "./review-settled.js";

const HARNESS = "skills/bin/harness.mjs";
const ROLE = "principles-review";

export async function branchReviewPorts(
  context: CommandContext,
  ref: string,
  worktree?: string,
): Promise<BranchReviewPorts> {
  const cwd = worktree ?? (await context.deps.root());
  const local = {
    ...context,
    deps: { ...context.deps, root: async () => cwd },
  };
  const ports = await sessionReviewPorts(local);
  const ledger = await openJudgeLedger(local);
  const git = async (...args: string[]) => {
    const done = await context.deps.runner.run("git", args, { cwd });
    if (done.code !== 0) {
      throw new JudgeError(
        `git ${args[0]} failed: ${done.stderr.trim()}. Check the branch, worktree and main ref.`,
      );
    }
    return done.stdout.trim();
  };
  return {
    snapshot: async () => {
      const head = await git(
        "rev-parse",
        "--verify",
        "--end-of-options",
        `${ref}^{commit}`,
      );
      return { head, diff: await git("diff", `main...${head}`, "--") };
    },
    spawn: (name, brief) => ports.spawn(name, brief),
    wait: (name) => ports.wait(name),
    read: (name) => ports.read(name),
    close: (name) => ports.close(name),
    record: async (head, findings) => {
      const event = await ledger.record({
        source: "claude",
        kind: "review.run",
        occurredAt: context.deps.clock.now().toISOString(),
        label: `branch:${head}`,
        stage: "review",
        findings,
      });
      if (!event.ok) {
        throw new JudgeError(
          `Branch review event rejected: ${event.message}. Fix the ledger and rerun review run.`,
        );
      }
    },
  };
}

/** Appends a review.run event for the PR, or refuses with the ledger's reason. */
async function recordReviewRun(
  { deps }: CommandContext,
  ledger: Ledger,
  pr: number,
  label: string,
  findings?: number,
): Promise<void> {
  const event = await ledger.record({
    source: "claude",
    kind: "review.run",
    occurredAt: deps.clock.now().toISOString(),
    number: pr,
    label,
    stage: "review",
    ...(findings === undefined ? {} : { findings }),
  });
  if (!event.ok) {
    throw new JudgeError(
      `The review.run event for PR #${pr} was rejected: ${event.message} Fix the ledger, then rerun \`harness review run ${pr}\`.`,
    );
  }
}

/**
 * The real ports of `review run`: the PR through gh, the Reviewer pane through the `session` tools
 * (so its launch records its tier source), its text from its report's summary, and the review.run events
 * through the judge's ledger.
 */
export async function sessionReviewPorts(
  context: CommandContext,
): Promise<ReviewPorts> {
  const { deps } = context;
  const root = await deps.root();
  const gh = await ghReviewIo(context);
  const ledger = await openJudgeLedger(context);
  const terminals = terminalsFor(deps);
  const registry = await SessionRegistry.open(deps);
  const tool = async (
    command: string,
    args: string[],
    what: string,
  ): Promise<string> => {
    const done: RunResult = await deps.runner.run(command, args, { cwd: root });
    if (done.code !== 0) {
      throw new JudgeError(
        `\`${what}\` failed: ${done.stderr.trim() || "no output"}. Fix that, then rerun \`harness review run\`.`,
      );
    }
    return done.stdout;
  };
  const harness = (...args: string[]) =>
    tool("node", [HARNESS, ...args], `harness ${args.slice(0, 2).join(" ")}`);
  return {
    view: (pr): Promise<PrView> => gh.view(pr),
    deltaOn: () => reviewDeltaOn(context),
    comment: (pr, body) => gh.comment(pr, body),
    spawn: async (name, brief) => {
      await harness(
        "session",
        "spawn",
        "--role",
        ROLE,
        "--name",
        name,
        ...(await briefFlags(deps.fs, root, name, brief)),
        "--no-wait",
      );
    },
    ...settledReads(harness),
    close: async (name) => {
      const ended = await endOnHc(terminals, registry, name, (text) =>
        deps.stderr(text),
      );
      if (typeof ended === "object") {
        throw new JudgeError(
          `${ended.error}. Fix that, then rerun \`harness review run\`.`,
        );
      }
    },
    record: (pr, label, findings) =>
      recordReviewRun(context, ledger, pr, label, findings),
  };
}
