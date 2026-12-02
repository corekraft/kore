import { beforeEach, describe, expect, it, vi } from "vitest";
import { readyOrder, type ReadyItem } from "./lanes-ready.js";
import { planMergeQueue, type QueuedPr } from "./merge-queue.js";

// The order is lanes-ready's rule, and its own spec pins it (ADR 0098): this spec gives it a fixed
// answer, so it tests only what the planner does with a pull request that is not approved yet.
vi.mock("./lanes-ready.js", () => ({ readyOrder: vi.fn() }));

const HEAD = "a".repeat(40);
const DISPATCH =
  "CI, scan, principles review and kore/evidence pass and coverage is missing: dispatch full.yml's full job for the head";
const IN_FLIGHT = "full run already in flight for the head: no second dispatch";
const NOT_APPROVED = "not approved";

/** An unapproved pull request whose precheck is ready except coverage, unless a field says otherwise. */
const unapproved = (
  number: number,
  overrides: Partial<QueuedPr> = {},
): QueuedPr => ({
  number,
  head: HEAD,
  approved: false,
  behindMain: false,
  evidenceHead: undefined,
  issue: number + 100,
  readyExceptCoverage: true,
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

describe("planMergeQueue: a pull request ready except coverage", () => {
  it("plans a full dispatch for an unapproved pull request whose only gap is coverage", () => {
    const plan = planMergeQueue({
      prs: [unapproved(3)],
      priorities: new Map(),
      ranked: false,
    });

    expect(plan.steps).toEqual([
      { pr: 3, action: "dispatch-full", reason: DISPATCH },
    ]);
    expect(plan.landing).toBeUndefined();
  });

  it("plans no dispatch for an unapproved pull request whose CI, scan or review does not pass", () => {
    const plan = planMergeQueue({
      prs: [unapproved(3, { readyExceptCoverage: false })],
      priorities: new Map(),
      ranked: false,
    });

    expect(plan.steps).toEqual([
      { pr: 3, action: "skip", reason: NOT_APPROVED },
    ]);
  });

  it("plans no second dispatch for a head whose full run is already in flight", () => {
    const plan = planMergeQueue({
      prs: [unapproved(3, { fullRunInFlight: true })],
      priorities: new Map(),
      ranked: false,
    });

    expect(plan.steps).toEqual([{ pr: 3, action: "skip", reason: IN_FLIGHT }]);
  });

  it("lands nothing for a dispatch, so an approved pull request later in the order still lands", () => {
    const approved: QueuedPr = {
      number: 4,
      head: HEAD,
      approved: true,
      behindMain: false,
      evidenceHead: HEAD,
      issue: 104,
      readyExceptCoverage: false,
      fullRunInFlight: false,
    };
    const plan = planMergeQueue({
      prs: [unapproved(3), approved],
      priorities: priorities(item(103, 0), item(104, 1)),
      ranked: false,
    });

    expect(plan.steps).toEqual([
      { pr: 3, action: "dispatch-full", reason: DISPATCH },
      {
        pr: 4,
        action: "land",
        reason: "approved, current, and proven at the head",
      },
    ]);
    expect(plan.landing).toBe(4);
  });
});
