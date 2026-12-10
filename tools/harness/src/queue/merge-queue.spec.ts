import { beforeEach, describe, expect, it, vi } from "vitest";
import { readyOrder, type ReadyItem } from "./lanes-ready.js";
import { planMergeQueue, type QueuedPr } from "./merge-queue.js";

vi.mock("./lanes-ready.js", () => ({ readyOrder: vi.fn() }));

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);
const LANDS = "approved, current, and proven at the head";
const ONE_PER_STEP = (pr: number) => `queued behind #${pr}: one land per step`;

const pr = (number: number, overrides: Partial<QueuedPr> = {}): QueuedPr => ({
  number,
  head: HEAD,
  approved: true,
  behindMain: false,
  evidenceHead: HEAD,
  issue: number + 100,
  readyExceptCoverage: false,
  fullRunInFlight: false,
  ...overrides,
});

const item = (number: number, priority: number): ReadyItem => ({
  number,
  priority,
  unblocks: 0,
  class: "standard",
  score: 0,
});

const priorities = (...items: ReadyItem[]) =>
  new Map(items.map((entry) => [entry.number, entry] as const));

beforeEach(() => {
  vi.mocked(readyOrder).mockReset();
  vi.mocked(readyOrder).mockReturnValue(
    (a, b) => a.priority - b.priority || a.number - b.number,
  );
});

describe("planMergeQueue: the priority order", () => {
  it("plans every PR in the computed priority order of its issue", () => {
    const plan = planMergeQueue({
      prs: [pr(1), pr(2), pr(3)],
      priorities: priorities(item(101, 2), item(102, 0), item(103, 1)),
      ranked: false,
    });

    expect(plan.steps).toEqual([
      { pr: 2, action: "land", reason: LANDS },
      { pr: 3, action: "skip", reason: ONE_PER_STEP(2) },
      { pr: 1, action: "skip", reason: ONE_PER_STEP(2) },
    ]);
    expect(plan.landing).toBe(2);
  });

  it("plans a PR with no computed priority after the ranked ones, by PR number", () => {
    const plan = planMergeQueue({
      prs: [pr(5, { issue: undefined }), pr(6, { issue: undefined }), pr(4)],
      priorities: priorities(item(104, 3)),
      ranked: false,
    });

    expect(plan.steps.map((step) => step.pr)).toEqual([4, 5, 6]);
    expect(plan.landing).toBe(4);
  });

  it("orders by the lanes-ready rule for the ranked flag it is given", () => {
    planMergeQueue({
      prs: [pr(1)],
      priorities: priorities(item(101, 0)),
      ranked: true,
    });

    expect(readyOrder).toHaveBeenCalledWith(true);
  });
});

describe("planMergeQueue: what may land", () => {
  it("never lands a PR that is behind main, and asks for main to be merged in", () => {
    const plan = planMergeQueue({
      prs: [pr(1, { behindMain: true }), pr(2)],
      priorities: priorities(item(101, 0), item(102, 1)),
      ranked: false,
    });

    expect(plan.steps).toEqual([
      {
        pr: 1,
        action: "merge-main",
        reason: "behind main: merge origin/main in, then rerun the evidence",
      },
      { pr: 2, action: "land", reason: LANDS },
    ]);
    expect(plan.landing).toBe(2);
  });

  it("never lands a PR whose evidence was written for an older head", () => {
    const plan = planMergeQueue({
      prs: [pr(1, { evidenceHead: OLD }), pr(2)],
      priorities: priorities(item(101, 0), item(102, 1)),
      ranked: false,
    });

    expect(plan.steps).toEqual([
      {
        pr: 1,
        action: "wait-evidence",
        reason:
          "evidence is older than the head: rerun pr evidence at the head",
      },
      { pr: 2, action: "land", reason: LANDS },
    ]);
    expect(plan.landing).toBe(2);
  });

  it("lands at most one PR per step, the first in priority order", () => {
    const plan = planMergeQueue({
      prs: [pr(1), pr(2), pr(3)],
      priorities: priorities(item(101, 1), item(102, 0), item(103, 2)),
      ranked: false,
    });

    const lands = plan.steps.filter((step) => step.action === "land");
    expect(lands.map((step) => step.pr)).toEqual([2]);
    expect(plan.landing).toBe(2);
  });
});

describe("planMergeQueue: a pending required check", () => {
  it("gives an approved head with a pending required check no land step, and the queue goes on to the next PR", () => {
    const plan = planMergeQueue({
      prs: [pr(1, { pendingChecks: ["check"] }), pr(2)],
      priorities: priorities(item(101, 0), item(102, 1)),
      ranked: false,
    });

    expect(plan.steps).toEqual([
      {
        pr: 1,
        action: "wait-checks",
        reason:
          "required check pending at the head: check. The queue lands the head once they pass.",
      },
      { pr: 2, action: "land", reason: LANDS },
    ]);
    expect(plan.landing).toBe(2);
  });

  it("names every pending required check in the wait reason", () => {
    const plan = planMergeQueue({
      prs: [pr(1, { pendingChecks: ["check", "scan"] })],
      priorities: priorities(item(101, 0)),
      ranked: false,
    });

    expect(plan.steps).toEqual([
      {
        pr: 1,
        action: "wait-checks",
        reason:
          "required check pending at the head: check, scan. The queue lands the head once they pass.",
      },
    ]);
    expect(plan.landing).toBeUndefined();
  });

  it("lands an approved head whose required checks are all finished, as before", () => {
    const plan = planMergeQueue({
      prs: [pr(1, { pendingChecks: [] })],
      priorities: priorities(item(101, 0)),
      ranked: false,
    });

    expect(plan.steps).toEqual([{ pr: 1, action: "land", reason: LANDS }]);
    expect(plan.landing).toBe(1);
  });
});

describe("planMergeQueue: a head the judge sent back", () => {
  const HELD =
    "the judge sent this head back: the judge must judge the head again, and approve it only if it passes";

  it("gives a sent-back head its own skip reason, which says the judge must judge the head again", () => {
    const plan = planMergeQueue({
      prs: [pr(1, { approved: false, held: true })],
      priorities: priorities(item(101, 0)),
      ranked: false,
    });

    expect(plan.steps).toEqual([{ pr: 1, action: "skip", reason: HELD }]);
    expect(plan.landing).toBeUndefined();
  });

  it("dispatches the full run for a sent-back head that is ready except coverage, as for any unapproved head", () => {
    const plan = planMergeQueue({
      prs: [pr(1, { approved: false, held: true, readyExceptCoverage: true })],
      priorities: priorities(item(101, 0)),
      ranked: false,
    });

    expect(plan.steps).toEqual([
      {
        pr: 1,
        action: "dispatch-full",
        reason: expect.stringContaining("dispatch full.yml's full job"),
      },
    ]);
  });
});

describe("planMergeQueue: approval and evidence", () => {
  it("waits for evidence on a PR that has none yet", () => {
    const plan = planMergeQueue({
      prs: [pr(1, { evidenceHead: undefined })],
      priorities: priorities(item(101, 0)),
      ranked: false,
    });

    expect(plan.steps).toEqual([
      {
        pr: 1,
        action: "wait-evidence",
        reason: "no evidence for the head yet",
      },
    ]);
    expect(plan.landing).toBeUndefined();
  });

  it("skips an unapproved PR, and never merges main into it", () => {
    const plan = planMergeQueue({
      prs: [pr(1, { approved: false, behindMain: true })],
      priorities: priorities(item(101, 0)),
      ranked: false,
    });

    expect(plan.steps).toEqual([
      { pr: 1, action: "skip", reason: "not approved" },
    ]);
    expect(plan.landing).toBeUndefined();
  });

  it("reports no landing when no PR is approved, current and proven", () => {
    const plan = planMergeQueue({
      prs: [pr(1, { approved: false }), pr(2, { evidenceHead: OLD })],
      priorities: priorities(item(101, 0), item(102, 1)),
      ranked: false,
    });

    expect(plan.landing).toBeUndefined();
    expect(plan.steps.some((step) => step.action === "land")).toBe(false);
  });

  it("plans an empty queue as no steps and no landing", () => {
    expect(
      planMergeQueue({ prs: [], priorities: new Map(), ranked: false }),
    ).toEqual({ steps: [], landing: undefined });
  });
});

describe("planMergeQueue: a release pull request behind main", () => {
  const plan = (overrides: Partial<QueuedPr>) =>
    planMergeQueue({
      prs: [pr(1, { behindMain: true, ...overrides })],
      priorities: priorities(),
      ranked: false,
    }).steps;

  it("lands it as a current one, and never merges main into it", () => {
    expect(plan({ release: true })).toEqual([
      { pr: 1, action: "land", reason: LANDS },
    ]);
  });

  it("still waits for its evidence at the head, as for a current one", () => {
    expect(plan({ release: true, evidenceHead: OLD })).toMatchObject([
      { action: "wait-evidence" },
    ]);
  });

  it("still merges main into any other pull request behind main", () => {
    expect(plan({})).toMatchObject([{ action: "merge-main" }]);
  });
});
