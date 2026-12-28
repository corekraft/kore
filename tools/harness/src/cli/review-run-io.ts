import {
  JudgeError,
  reviewRunLine,
  trustOf,
  type BranchReviewPorts,
  type BundleCheck,
  type PrView,
  type ReviewPorts,
} from "../judge/index.js";
import type { Ledger } from "../ledger/index.js";
import {
  bundleCommit,
  withoutGitEnv,
  type CliDeps,
  type CommandContext,
  type RunResult,
} from "../runtime/index.js";
import {
  briefArgs,
  endOnHc,
  SessionRegistry,
  terminalsFor,
} from "../session/index.js";
import { reviewDeltaOn } from "./review-delta-flag.js";
import {
  openJudgeLedger,
  repoOf,
  reviewersOf,
  type RepositoryMode,
} from "./judge-shared.js";
import { ghReviewIo } from "./review-gh.js";
import { settledReads } from "./review-settled.js";

const HARNESS = "skills/bin/harness.mjs";
const ROLE = "principles-review";

interface VerdictRecord {
  label: string;
  findings: number | undefined;
  rules: readonly string[] | undefined;
}

const ruleField = (rules?: readonly string[]) =>
  rules === undefined || rules.length === 0 ? {} : { rules: rules.join(",") };

async function requireOriginMain(
  context: CommandContext,
  cwd: string,
): Promise<void> {
  const found = await context.deps.runner.run(
    "git",
    [
      "rev-parse",
      "--verify",
      "--quiet",
      "--end-of-options",
      "origin/main^{commit}",
    ],
    { cwd },
  );
  if (found.code !== 0) {
    throw new JudgeError(
      "origin/main is not in this checkout. Run `git fetch origin main`, then rerun `harness review run`.",
    );
  }
}

export async function branchReviewPorts(
  context: CommandContext,
  ref: string,
  worktree?: string,
  light?: NonNullable<BranchReviewPorts["light"]>,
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
      await requireOriginMain(context, cwd);
      const head = await git(
        "rev-parse",
        "--verify",
        "--end-of-options",
        `${ref}^{commit}`,
      );
      return { head, diff: await git("diff", `origin/main...${head}`, "--") };
    },
    spawn: (name, brief) => ports.spawn(name, brief),
    wait: (name) => ports.wait(name),
    read: (name) => ports.read(name),
    close: (name) => ports.close(name),
    ...(light === undefined ? {} : { light }),
    record: async (head, findings, rules) => {
      const event = await ledger.record({
        source: "claude",
        kind: "review.run",
        occurredAt: context.deps.clock.now().toISOString(),
        label: `branch:${head}`,
        stage: "review",
        findings,
        ...ruleField(rules),
      });
      if (!event.ok) {
        throw new JudgeError(
          `Branch review event rejected: ${event.message}. Fix the ledger and rerun review run.`,
        );
      }
    },
  };
}

async function recordReviewRun(
  { deps }: CommandContext,
  ledger: Ledger,
  pr: number,
  { label, findings, rules }: VerdictRecord,
): Promise<void> {
  const event = await ledger.record({
    source: "claude",
    kind: "review.run",
    occurredAt: deps.clock.now().toISOString(),
    number: pr,
    label,
    stage: "review",
    ...(findings === undefined ? {} : { findings }),
    ...ruleField(rules),
  });
  if (!event.ok) {
    throw new JudgeError(
      `The review.run event for PR #${pr} was rejected: ${event.message} Fix the ledger, then rerun \`harness review run ${pr}\`.`,
    );
  }
}

export async function sessionReviewPorts(
  context: CommandContext,
  mode: RepositoryMode = "platform",
): Promise<ReviewPorts> {
  const { deps } = context;
  const root = await deps.root();
  const gh = await ghReviewIo(context, mode);
  const ledgered = mode === "platform";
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
    deltaOn: async () => ledgered && (await reviewDeltaOn(context)),
    trust: () => trustOf(deps.fs, root),
    notice: (line) => deps.stderr(`${line}\n`),
    reviewers: async () => (await gh.identity()).reviewers,
    listedReviewers: async () => reviewersOf(context, await repoOf(context)),
    comment: async (pr, body) =>
      gh.comment(pr, body, (await gh.identity()).env),
    spawn: async (name, brief) => {
      await harness(
        "session",
        "spawn",
        "--role",
        ROLE,
        "--name",
        name,
        ...(await briefArgs(deps.fs, root, name, brief)),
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
    record: async (pr, label, findings, rules) => {
      if (ledgered) {
        await recordReviewRun(context, ledger, pr, { label, findings, rules });
      }
    },
    ...runLinePorts(deps, root, tool),
  };
}

type Tool = (command: string, args: string[], what: string) => Promise<string>;

export function runLinePorts(
  deps: Pick<CliDeps, "runner" | "env">,
  root: string,
  tool: Tool,
): Pick<ReviewPorts, "runLine" | "bundleSound"> {
  const git = (args: string[]) =>
    deps.runner.run("git", args, { cwd: root, env: withoutGitEnv(deps.env) });
  return {
    runLine: async () => {
      const branch = await tool(
        "git",
        ["rev-parse", "--abbrev-ref", "HEAD"],
        "git rev-parse",
      );
      const head = await tool("git", ["rev-parse", "HEAD"], "git rev-parse");
      return reviewRunLine(branch.trim(), head.trim(), bundleCommit());
    },
    bundleSound: async (bundle, head): Promise<BundleCheck> => {
      if (bundle === "none") {
        return { sound: false };
      }
      const base = await git(["merge-base", head, "origin/main"]);
      if (base.code !== 0) {
        return {
          sound: false,
          gitError: `git could not find the merge base of the head and origin/main: ${base.stderr.trim()}`,
        };
      }
      const merge = base.stdout.trim();
      const diff = await git([
        "diff",
        "--quiet",
        bundle,
        merge,
        "--",
        "tools/harness",
      ]);
      if (diff.code === 0) {
        return { sound: true };
      }
      if (diff.code === 1) {
        return { sound: false };
      }
      return {
        sound: false,
        gitError: `git could not compare the bundle with the merge base ${merge}: ${diff.stderr.trim()}`,
      };
    },
  };
}
