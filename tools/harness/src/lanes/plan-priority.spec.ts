import { beforeEach, describe, expect, it, vi } from "vitest";
import { planSync, type PlanIssue } from "./plan.js";
import { stubPlacement } from "./plan-support.js";
import { priorityOf } from "./placement.js";

vi.mock("./placement.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./placement.js")>()),
  laneOf: vi.fn(),
  isOwnerGated: vi.fn(),
  priorityOf: vi.fn(),
  issueDescription: vi.fn(),
  prDescription: vi.fn(),
  prRefs: vi.fn(),
}));

const issue = (number: number, extra: Partial<PlanIssue> = {}): PlanIssue => ({
  number,
  title: `Ticket ${number}`,
  state: "OPEN",
  labels: ["placed"],
  blockedBy: [],
  body: "",
  subIssues: 0,
  ...extra,
});

beforeEach(stubPlacement);

describe("planSync: priority", () => {
  it("does not write an expedite-shaped ticket at P1", () => {
    // Plan 18 computes expedite on read; bd never carries it. Ticket 12 gates
    // three open tickets, yet it is created at P2 and the planner never hands
    // priorityOf a graph-derived class.
    const gate = [{ number: 12, state: "OPEN" as const }];
    const writes = planSync({
      issues: [
        issue(12, { labels: ["placed", "plan-18"] }),
        issue(13, { blockedBy: gate }),
        issue(14, { blockedBy: gate }),
        issue(15, { blockedBy: gate }),
      ],
      prs: [],
      bd: [],
    });
    expect(writes).toContainEqual(
      expect.objectContaining({ op: "create", id: "kore-12", priority: 2 }),
    );
    for (const [input] of vi.mocked(priorityOf).mock.calls) {
      expect(input).not.toHaveProperty("expedite");
    }
  });
});
