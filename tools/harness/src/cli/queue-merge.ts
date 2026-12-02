// `queue merge [--dry-run]`: lands the approved pull requests one at a time, in computed priority
// order. A pull request behind main is brought up to main; the first one approved, current and
// proven at its head lands through `judge merge`, the same command a judge runs. Reads GitHub, bd and
// the ranking; --dry-run changes nothing. A failed branch update or land stops the run and names the
// pull request; a failed full dispatch is reported on its line and the run goes on.
import {
  planMergeQueue,
  runMergeQueue,
  type MergeQueueActions,
  type MergeQueuePlan,
  type MergeQueueRun,
  type RunStep,
  type StepOutcome,
  type WriteResult,
} from "../queue/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { mergeCommand } from "./judge-merge-commands.js";
import { QueueError } from "./queue-error.js";
import { repoName } from "./queue-gh.js";
import { dispatchFull, runFullSuites } from "./queue-merge-full.js";
import { readMergeQueue } from "./queue-merge-read.js";

const FAILED = 1;

/** Runs an action, turning a reported error into its message and a non-zero exit. */
async function guarded(
  { json, deps }: CommandContext,
  action: () => Promise<number>,
): Promise<number> {
  try {
    return await action();
  } catch (error) {
    if (!(error instanceof QueueError)) {
      throw error;
    }
    deps.stderr(
      `${json ? `${JSON.stringify({ error: error.message })}\n` : ""}${error.message}\n`,
    );
    return FAILED;
  }
}

const CONFLICT = /conflict/i;
const AUTH = /\bauth|401|403|credentials|not logged/i;

/**
 * The error for a failed branch update, naming the next step that applies: a conflict is resolved by
 * hand, an authentication failure by gh auth status, and any other failure is only rerun.
 */
function updateFailure(pr: number, stderr: string): string {
  const detail = stderr.trim() || "no output";
  if (CONFLICT.test(stderr)) {
    return `PR #${pr} conflicts with main, so gh pr update-branch could not merge main in. Next step: merge origin/main into its branch by hand (never rebase or force-push), or remove its approval so the queue skips it; then rerun \`harness queue merge\`.`;
  }
  if (AUTH.test(stderr)) {
    return `gh pr update-branch failed for PR #${pr}: ${detail}. Check \`gh auth status\`, then rerun \`harness queue merge\`.`;
  }
  return `gh pr update-branch failed for PR #${pr}: ${detail}. Then rerun \`harness queue merge\`.`;
}

/** GitHub's refusal of a dispatch on a branch whose workflow file predates the workflow_dispatch trigger. */
const NO_DISPATCH_TRIGGER = /'workflow_dispatch' trigger/;

/** The error for that refusal: the branch needs main merged in, which brings the trigger, then a rerun (#2971). */
function staleBranch(pr: number): string {
  return `PR #${pr}'s branch predates full.yml's workflow_dispatch trigger, so its full job cannot be dispatched: needs update-branch. Next step: gh pr update-branch it (a merge, never a rebase), rerun its pr evidence, then rerun \`harness queue merge\`.`;
}

/** Merges main into a pull request's head with gh (a merge commit, never a rebase); a failure names the pull request and the next step. */
async function updateBranch(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
): Promise<WriteResult> {
  const done = await context.deps.runner.run(
    "gh",
    ["pr", "update-branch", String(pr), "--repo", repo],
    { cwd: root },
  );
  return done.code === 0
    ? { ok: true }
    : { ok: false, error: updateFailure(pr, done.stderr) };
}

/**
 * Lands one pull request: first the full suites on the head the plan read, then judge merge, run in
 * this process with its output captured, whose own refusal names the pull request and is the error.
 * Nothing here calls gh pr merge. A pull request the read gave no head is refused, never landed.
 */
async function land(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  head: string | undefined,
): Promise<WriteResult> {
  if (head === undefined) {
    return {
      ok: false,
      error: `PR #${pr} is not in this run's read, so it has no planned head to test. Rerun \`harness queue merge\`.`,
    };
  }
  const full = await runFullSuites({ context, root, repo }, pr, head);
  if (!full.ok) {
    return full;
  }
  const printed: string[] = [];
  const code = await mergeCommand.run({
    json: false,
    options: {},
    operand: String(pr),
    deps: {
      ...context.deps,
      stdout: (text: string) => printed.push(text),
      stderr: (text: string) => printed.push(text),
    },
  });
  return code === 0
    ? { ok: true }
    : { ok: false, error: printed.join("").trim() };
}

/**
 * A full dispatch for a pull request's planned head, which it must still have. Nothing waits on the
 * run it makes: the head's green full run is what a later judge approve reads (#2940).
 */
async function fullDispatch(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  head: string | undefined,
): Promise<WriteResult> {
  if (head === undefined) {
    return {
      ok: false,
      error: `PR #${pr} is not in this run's read, so it has no planned head to dispatch for. Rerun \`harness queue merge\`.`,
    };
  }
  const result = await dispatchFull({ context, root, repo }, pr, head);
  if (!result.ok && NO_DISPATCH_TRIGGER.test(result.error)) {
    return { ok: false, error: staleBranch(pr) };
  }
  return result;
}

/**
 * The run's writes, bound to this checkout and repository. Each pull request's head is the one
 * the plan read, so a land tests exactly the head that was planned.
 */
function actionsOf(
  context: CommandContext,
  root: string,
  repo: string,
  heads: ReadonlyMap<number, string>,
): MergeQueueActions {
  return {
    updateBranch: (pr) => updateBranch(context, root, repo, pr),
    dispatchFull: (pr) => fullDispatch(context, root, repo, pr, heads.get(pr)),
    land: (pr) => land(context, root, repo, pr, heads.get(pr)),
  };
}

/** One step's line: its pull request, its label (the planned action, or what became of it), and why. */
const lineOf = (step: { pr: number; reason: string }, label: string): string =>
  `#${step.pr} ${label}: ${step.reason}\n`;

/** The label a settled step prints: a full dispatch reads as such, every other outcome as its name. */
const outcomeLabel = (outcome: StepOutcome): string =>
  outcome === "full-dispatched" ? "full dispatched" : outcome;

function renderPlan(plan: MergeQueuePlan, json: boolean): string {
  if (json) {
    return `${JSON.stringify({ dryRun: true, landing: plan.landing, steps: plan.steps })}\n`;
  }
  const lines = plan.steps.map((step) => lineOf(step, step.action));
  return `${lines.join("")}dry run: nothing was changed\n`;
}

function renderRun(
  plan: MergeQueuePlan,
  run: MergeQueueRun,
  json: boolean,
): string {
  if (json) {
    return `${JSON.stringify({
      dryRun: false,
      landing: plan.landing,
      steps: run.steps,
      ...(run.landed === undefined ? {} : { landed: run.landed }),
      ...(run.failed === undefined ? {} : { failed: run.failed }),
    })}\n`;
  }
  const lines = run.steps.map((step: RunStep) =>
    step.outcome === "failed" && step.error !== undefined
      ? lineOf({ pr: step.pr, reason: step.error }, "failed")
      : lineOf(step, outcomeLabel(step.outcome)),
  );
  const verdict =
    run.landed === undefined ? "nothing landed" : `landed #${run.landed}`;
  return `${lines.join("")}${verdict}\n`;
}

async function queueMerge(context: CommandContext): Promise<number> {
  const { deps, json, options } = context;
  const root = await deps.root();
  const repo = await repoName(context, root);
  const input = await readMergeQueue(context, root, repo);
  const plan = planMergeQueue(input);
  if (options["dry-run"] === true) {
    deps.stdout(renderPlan(plan, json));
    return 0;
  }
  const heads = new Map(input.prs.map((pull) => [pull.number, pull.head]));
  const run = await runMergeQueue(plan, actionsOf(context, root, repo, heads));
  deps.stdout(renderRun(plan, run, json));
  if (run.failed !== undefined) {
    deps.stderr(
      `queue merge stopped at PR #${run.failed.pr}: ${run.failed.error}\n`,
    );
    return FAILED;
  }
  return 0;
}

export const queueMergeCommand = {
  summary:
    "Lands the approved pull requests one at a time, in computed priority order: brings a pull request behind main up to main, dispatches the full job for an unapproved one whose precheck is ready except coverage, and lands the first that is approved, current and proven at its head through judge merge.",
  options: { "dry-run": "boolean" },
  run: (context: CommandContext) => guarded(context, () => queueMerge(context)),
} satisfies Omit<Command, "help">;
