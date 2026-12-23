import {
  ACTIVATION,
  activationOn,
  BranchReview,
  JudgeError,
  LIGHT_PATH_FLAG,
  MAX_REVIEW_RUNS,
  PATTERNS,
  ReviewRun,
  STAGED_RELEASE,
  stagedReleaseOn,
  lightSkipReason,
  type BranchReviewResult,
  type Pattern,
  type ReviewRunResult,
} from "../judge/index.js";
import { mainRoot, type CommandContext } from "../runtime/index.js";
import { senderFrom } from "../sender/index.js";
import { failed, prNumber } from "./judge-shared.js";
import { targetOf } from "./judge-target.js";
import { localFlagOn } from "./pr-open-review.js";
import { branchReviewPorts, sessionReviewPorts } from "./review-run-io.js";

const USAGE =
  "Run `harness review run <pr> [--repo owner/name] [--json]` or `harness review run --branch <ref> [--pattern <pattern>] [--json]` or `harness review run --worktree <path> [--pattern <pattern>] [--json]`.";

const PATTERN_USAGE =
  "--pattern goes with --branch or --worktree, not with a PR number. Run `harness review run --branch HEAD --pattern <pattern>`, or drop --pattern to review the PR.";

function summaryOf(done: ReviewRunResult): string {
  const after = done.runs > 1 ? ` after ${done.runs} reviews` : "";
  return done.posted
    ? `PR #${done.pr}: principles-review verdict posted for head ${done.head}${after}\n`
    : `PR #${done.pr}: the verdict for head ${done.head} was already posted; nothing posted${after}\n`;
}

function branchSummary(done: BranchReviewResult): string {
  if (done.reason !== undefined) {
    return `Branch head ${done.head}: no principles-review pane started. ${done.reason}\n`;
  }
  return `Branch head ${done.head}: principles-review ${done.verdict}\n${done.findings.map((finding) => `${finding}\n`).join("")}`;
}

async function patternOf(
  context: CommandContext,
  value: string | boolean | undefined,
): Promise<Pattern | undefined> {
  if (value === undefined) {
    return undefined;
  }
  const pattern = PATTERNS.find((known) => known === value);
  if (pattern !== undefined) {
    return pattern;
  }
  if (
    value === ACTIVATION &&
    (await activationOn(context.deps.fs, await mainRoot(context.deps)))
  ) {
    return ACTIVATION;
  }
  if (value === STAGED_RELEASE) {
    if (await stagedReleaseOn(context.deps.fs, await mainRoot(context.deps))) {
      return STAGED_RELEASE;
    }
    throw new JudgeError(
      `Safety pattern "${STAGED_RELEASE}" is off: the judge-staged-release flag is off in the local overlay. Pass one of ${PATTERNS.join(", ")} to --pattern. The flag turns on only through \`harness flag activate\`, never by a hand edit of the overlay.`,
    );
  }
  throw new JudgeError(
    `Unknown safety pattern "${String(value)}". Pass one of ${PATTERNS.join(", ")} to --pattern.`,
  );
}

async function lightSkipOf(
  context: CommandContext,
  pattern: Pattern | undefined,
): Promise<((diff: string) => string | undefined) | undefined> {
  if (pattern === undefined) {
    return undefined;
  }
  const main = await mainRoot(context.deps);
  const flagOn =
    main === undefined
      ? false
      : await localFlagOn(
          { ...context, deps: { ...context.deps, root: async () => main } },
          LIGHT_PATH_FLAG,
        );
  return (diff) => lightSkipReason(diff, flagOn, pattern);
}

export async function reviewRunRun(context: CommandContext): Promise<number> {
  try {
    const branch = context.options["branch"];
    const worktree = context.options["worktree"];
    const repo = context.options["repo"];
    const pattern = await patternOf(context, context.options["pattern"]);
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
          await lightSkipOf(context, pattern),
        ),
      ).run();
      context.deps.stdout(
        context.json ? `${JSON.stringify(done)}\n` : branchSummary(done),
      );
      return 0;
    }
    if (pattern !== undefined) {
      throw new JudgeError(PATTERN_USAGE);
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
