import type { MergeQueuePlan, QueueStep } from "./merge-queue.js";

export type WriteResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string };

export interface MergeQueueActions {
  updateBranch(pr: number): Promise<WriteResult>;
  dispatchFull(pr: number): Promise<WriteResult>;
  land(pr: number): Promise<WriteResult>;
}

export type StepOutcome =
  "reported" | "updated" | "full-dispatched" | "landed" | "failed" | "not-run";

export interface RunStep extends QueueStep {
  readonly outcome: StepOutcome;
  readonly error?: string;
}

export interface MergeQueueRun {
  readonly steps: readonly RunStep[];
  readonly landed?: number;
  readonly failed?: { readonly pr: number; readonly error: string };
}

interface Settled {
  readonly outcome: StepOutcome;
  readonly landed: boolean;
  readonly error?: string;
}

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

function settle(
  result: WriteResult,
  outcome: StepOutcome,
  landed: boolean,
): Settled {
  return result.ok
    ? { outcome, landed }
    : { outcome: "failed", landed: false, error: result.error };
}
