/**
 * Runs a merge queue plan (plan 18, Step 6): walks its steps in order, through two injected
 * actions. A `merge-main` step brings its pull request up to main; the `land` step lands the one
 * pull request the plan lands, through the land action, which the command gives `judge merge`. Pure
 * apart from those actions: nothing here reads GitHub or runs a process.
 */
import type { MergeQueuePlan, QueueStep } from "./merge-queue.js";

/** The result of one write: ok, or the error the write reported, named for the operator. */
export type WriteResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string };

/** The writes a run makes; the caller supplies them, so the run is testable with fakes. */
export interface MergeQueueActions {
  /** Merges main into the pull request's head, which moves the head and needs its evidence rerun. */
  updateBranch(pr: number): Promise<WriteResult>;
  /** Dispatches full.yml's full job for the pull request's head, without waiting for it; lands nothing. */
  dispatchFull(pr: number): Promise<WriteResult>;
  /** Lands the pull request through `judge merge`, which re-runs the precheck and squash-merges. */
  land(pr: number): Promise<WriteResult>;
}

/** What became of one planned step: reported without a write, updated, full-dispatched, landed, failed, or not run. */
export type StepOutcome =
  "reported" | "updated" | "full-dispatched" | "landed" | "failed" | "not-run";

export interface RunStep extends QueueStep {
  readonly outcome: StepOutcome;
  /** The error a failed step's write reported, named for the operator; absent for any other outcome. */
  readonly error?: string;
}

export interface MergeQueueRun {
  /** One entry per planned step, in the plan's order. */
  readonly steps: readonly RunStep[];
  /** The pull request that landed, when the run landed one. */
  readonly landed?: number;
  /** The write that failed and stopped the run, with its pull request and error. */
  readonly failed?: { readonly pr: number; readonly error: string };
}

/** One step as it settled: its outcome, whether it landed, and the error when its write failed. */
interface Settled {
  readonly outcome: StepOutcome;
  readonly landed: boolean;
  readonly error?: string;
}

/**
 * Walks the plan. A failed full dispatch is reported on its pull request and the run goes on, as a
 * skip does: it lands nothing, so the next pull request in order still gets its step (#2971). A
 * failed branch update or land stops the run and names its pull request; so does the landing, the
 * only land a plan makes, after which the remaining steps wait for the next run.
 */
export async function runMergeQueue(
  plan: MergeQueuePlan,
  actions: MergeQueueActions,
): Promise<MergeQueueRun> {
  const steps: RunStep[] = [];
  let landed: number | undefined;
  let failed: { pr: number; error: string } | undefined;
  for (const planned of plan.steps) {
    if (failed !== undefined || landed !== undefined) {
      steps.push({ ...planned, outcome: "not-run" });
      continue;
    }
    const settled = await runStep(planned, actions);
    if (settled.error !== undefined && planned.action !== "dispatch-full") {
      failed = { pr: planned.pr, error: settled.error };
    } else if (settled.landed) {
      landed = planned.pr;
    }
    steps.push({
      ...planned,
      outcome: settled.outcome,
      ...(settled.error === undefined ? {} : { error: settled.error }),
    });
  }
  return {
    steps,
    ...(landed === undefined ? {} : { landed }),
    ...(failed === undefined ? {} : { failed }),
  };
}

/** One planned step: the write it makes, if any, and how that write settled. */
async function runStep(
  step: QueueStep,
  actions: MergeQueueActions,
): Promise<Settled> {
  if (step.action === "merge-main") {
    return settle(await actions.updateBranch(step.pr), "updated", false);
  }
  if (step.action === "dispatch-full") {
    return settle(
      await actions.dispatchFull(step.pr),
      "full-dispatched",
      false,
    );
  }
  if (step.action === "land") {
    return settle(await actions.land(step.pr), "landed", true);
  }
  return { outcome: "reported", landed: false };
}

/** A write that succeeded settles to its outcome; one that failed settles to failed, with its error. */
function settle(
  result: WriteResult,
  outcome: StepOutcome,
  landed: boolean,
): Settled {
  return result.ok
    ? { outcome, landed }
    : { outcome: "failed", landed: false, error: result.error };
}
