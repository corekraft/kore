import { describe, expect, it, vi } from "vitest";
import type { MergeQueuePlan, QueueStep } from "./merge-queue.js";
import {
  runMergeQueue,
  type MergeQueueActions,
  type WriteResult,
} from "./merge-queue-run.js";

// The actions are the only effects: each one is a fake here, and the spec checks which ones a plan
// calls, in what order, and what the run stops on (ADR 0098).

const step = (
  pr: number,
  action: QueueStep["action"],
  reason = `${action} reason`,
): QueueStep => ({ pr, action, reason });

const plan = (steps: QueueStep[], landing?: number): MergeQueuePlan => ({
  steps,
  landing,
});

const ok = (): Promise<WriteResult> => Promise.resolve({ ok: true });
const fail = (error: string): Promise<WriteResult> =>
  Promise.resolve({ ok: false, error });

/** The two actions as spies: each answers ok unless a test overrides it, and records its calls. */
function actionsWith(overrides: Partial<MergeQueueActions> = {}) {
  const updateBranch: MergeQueueActions["updateBranch"] =
    overrides.updateBranch ?? ok;
  const land: MergeQueueActions["land"] = overrides.land ?? ok;
  const dispatchFull: MergeQueueActions["dispatchFull"] =
    overrides.dispatchFull ?? ok;
  return {
    updateBranch: vi.fn(updateBranch),
    dispatchFull: vi.fn(dispatchFull),
    land: vi.fn(land),
  };
}

describe("runMergeQueue", () => {
  it("lands the planned pull request through the land action, and only that one", async () => {
    const actions = actionsWith();
    const run = await runMergeQueue(
      plan([step(7, "land"), step(8, "skip", "queued behind #7")], 7),
      actions,
    );
    expect(actions.land.mock.calls).toEqual([[7]]);
    expect(actions.updateBranch).not.toHaveBeenCalled();
    expect(run.landed).toBe(7);
    expect(run.failed).toBeUndefined();
  });

  it("never calls land for a pull request the plan does not land", async () => {
    const actions = actionsWith();
    await runMergeQueue(
      plan([step(3, "skip", "not approved"), step(4, "wait-evidence")]),
      actions,
    );
    expect(actions.land).not.toHaveBeenCalled();
    expect(actions.updateBranch).not.toHaveBeenCalled();
  });

  it("brings a pull request behind main up to main with the update action, and never lands it", async () => {
    const actions = actionsWith();
    const run = await runMergeQueue(
      plan([step(5, "merge-main"), step(6, "land")], 6),
      actions,
    );
    expect(actions.updateBranch.mock.calls).toEqual([[5]]);
    expect(actions.land.mock.calls).toEqual([[6]]);
    expect(run.steps[0]?.outcome).toBe("updated");
  });
});

describe("runMergeQueue when a step fails or the queue has landed", () => {
  it("stops at the first failed land, names its pull request and error, and runs nothing after it", async () => {
    const actions = actionsWith({
      land: vi.fn(() =>
        fail("PR #7 was not merged: the precheck did not pass."),
      ),
    });
    const run = await runMergeQueue(
      plan([step(7, "land"), step(9, "merge-main")], 7),
      actions,
    );
    expect(run.failed).toEqual({
      pr: 7,
      error: "PR #7 was not merged: the precheck did not pass.",
    });
    expect(run.steps.map((s) => s.outcome)).toEqual(["failed", "not-run"]);
    expect(actions.updateBranch).not.toHaveBeenCalled();
  });

  it("stops at a failed branch update and names the pull request and its error", async () => {
    const actions = actionsWith({
      updateBranch: vi.fn(() => fail("gh pr update-branch: conflicts")),
    });
    const run = await runMergeQueue(
      plan([step(5, "merge-main"), step(6, "land")], 6),
      actions,
    );
    expect(run.failed).toEqual({
      pr: 5,
      error: "gh pr update-branch: conflicts",
    });
    expect(actions.land).not.toHaveBeenCalled();
  });

  it("runs no merge-main after the landing: those wait for the next run", async () => {
    const actions = actionsWith();
    const run = await runMergeQueue(
      plan([step(7, "land"), step(8, "merge-main")], 7),
      actions,
    );
    expect(actions.updateBranch).not.toHaveBeenCalled();
    expect(run.steps.map((s) => s.outcome)).toEqual(["landed", "not-run"]);
  });

  it("reports skip and wait steps as reported, with their reasons, and calls nothing for them", async () => {
    const actions = actionsWith();
    const run = await runMergeQueue(
      plan([
        step(1, "skip", "not approved"),
        step(2, "wait-evidence", "no evidence"),
      ]),
      actions,
    );
    expect(run.steps).toEqual([
      { pr: 1, action: "skip", reason: "not approved", outcome: "reported" },
      {
        pr: 2,
        action: "wait-evidence",
        reason: "no evidence",
        outcome: "reported",
      },
    ]);
    expect(run.landed).toBeUndefined();
  });
});
