import { describe, expect, it, vi } from "vitest";
import type { MergeQueuePlan, QueueStep } from "./merge-queue.js";
import {
  runMergeQueue,
  type MergeQueueActions,
  type WriteResult,
} from "./merge-queue-run.js";

// The actions are the only effects: each is a fake here. These cases pin the full-dispatch step: it
// makes one write, settles as a full dispatch, lands nothing, and a failed dispatch is reported on its
// line while the run goes on.

const DISPATCH: QueueStep = {
  pr: 3,
  action: "dispatch-full",
  reason:
    "CI, scan, principles review and kore/evidence pass and coverage is missing: dispatch full.yml's full job for the head",
};
const LAND: QueueStep = {
  pr: 4,
  action: "land",
  reason: "approved, current, and proven at the head",
};

const ok = (): Promise<WriteResult> => Promise.resolve({ ok: true });
const fail = (error: string): Promise<WriteResult> =>
  Promise.resolve({ ok: false, error });

/** The three actions as spies: each answers ok unless a test overrides it. */
function actionsWith(overrides: Partial<MergeQueueActions> = {}) {
  return {
    updateBranch: vi.fn(overrides.updateBranch ?? ok),
    land: vi.fn(overrides.land ?? ok),
    dispatchFull: vi.fn(overrides.dispatchFull ?? ok),
  };
}

const plan = (steps: QueueStep[], landing?: number): MergeQueuePlan => ({
  steps,
  landing,
});

describe("runMergeQueue: a full dispatch step", () => {
  it("dispatches the full job for its pull request and settles as full-dispatched", async () => {
    const actions = actionsWith();
    const run = await runMergeQueue(plan([DISPATCH]), actions);
    expect(actions.dispatchFull.mock.calls).toEqual([[3]]);
    expect(run.steps).toEqual([{ ...DISPATCH, outcome: "full-dispatched" }]);
    expect(run.landed).toBeUndefined();
  });

  it("lands nothing for the dispatch, and the approved pull request after it still lands", async () => {
    const actions = actionsWith();
    const run = await runMergeQueue(plan([DISPATCH, LAND], 4), actions);
    expect(actions.land.mock.calls).toEqual([[4]]);
    expect(run.landed).toBe(4);
  });

  it("reports a failed dispatch on its pull request and goes on, so the next pull request in order still gets its dispatch", async () => {
    const actions = actionsWith({
      dispatchFull: (pr) =>
        pr === 3 ? fail("gh workflow run failed: HTTP 422") : ok(),
    });
    const next: QueueStep = { ...DISPATCH, pr: 5 };
    const run = await runMergeQueue(plan([DISPATCH, next]), actions);
    expect(actions.dispatchFull.mock.calls).toEqual([[3], [5]]);
    expect(run.steps).toEqual([
      {
        ...DISPATCH,
        outcome: "failed",
        error: "gh workflow run failed: HTTP 422",
      },
      { ...next, outcome: "full-dispatched" },
    ]);
    expect(run.failed).toBeUndefined();
  });

  it("goes on past a failed dispatch to the pull request it lands, and lands it", async () => {
    const actions = actionsWith({
      dispatchFull: () => fail("does not have 'workflow_dispatch' trigger"),
    });
    const run = await runMergeQueue(plan([DISPATCH, LAND], 4), actions);
    expect(actions.land.mock.calls).toEqual([[4]]);
    expect(run.landed).toBe(4);
    expect(run.failed).toBeUndefined();
  });

  it("stops at a failed land, names its pull request and error, and dispatches nothing after it", async () => {
    const actions = actionsWith({
      land: () => fail("PR #4 was not merged: the precheck did not pass."),
    });
    const after: QueueStep = { ...DISPATCH, pr: 5 };
    const run = await runMergeQueue(plan([LAND, after], 4), actions);
    expect(run.failed).toEqual({
      pr: 4,
      error: "PR #4 was not merged: the precheck did not pass.",
    });
    expect(actions.dispatchFull).not.toHaveBeenCalled();
    expect(run.steps.map((step) => step.outcome)).toEqual([
      "failed",
      "not-run",
    ]);
  });
});
