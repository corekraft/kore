import { beforeEach, describe, expect, it, vi } from "vitest";
import { planSync, type BdItem, type PlanIssue, type PlanPr } from "./plan.js";
import { stubPlacement } from "./plan-support.js";

// The planner's bd-native ids: an id bd made itself, such as `kore-m7eh`, not
// `kore-<N>` or `kore-pr<N>`. The planner never writes one and never stops on
// one, so the numeric items' writes come out as if it were not there.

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

const pr = (number: number, extra: Partial<PlanPr> = {}): PlanPr => ({
  number,
  title: `PR ${number}`,
  state: "OPEN",
  body: "",
  labels: [],
  mergeState: "CLEAN",
  ...extra,
});

const bd = (id: string, extra: Partial<BdItem> = {}): BdItem => ({
  id,
  status: "open",
  priority: 2,
  labels: [],
  dependsOn: [],
  ...extra,
});

beforeEach(stubPlacement);

describe("planSync: a bd-native id beside numeric ids", () => {
  const issues = [
    issue(12, { blockedBy: [{ number: 11, state: "OPEN" }] }),
    issue(11),
    issue(9, { state: "CLOSED" }),
  ];
  const prs = [pr(30, { body: "Refs #12" })];

  it("writes the numeric ids' creates, edges and closes exactly as without it", () => {
    const withoutNative = planSync({ issues, prs, bd: [bd("kore-9")] });
    const withNative = planSync({
      issues,
      prs,
      bd: [bd("kore-9"), bd("kore-m7eh")],
    });
    expect(withNative).toEqual(withoutNative);
    expect(withNative.map((w) => w.op)).toEqual([
      "create",
      "create",
      "create",
      "blocks",
      "blocks",
      "close",
    ]);
  });

  it("names no bd-native id in any write, even when that item depends on a numeric one", () => {
    const writes = planSync({
      issues,
      prs,
      bd: [bd("kore-9"), bd("kore-m7eh", { dependsOn: ["kore-12"] })],
    });
    expect(JSON.stringify(writes)).not.toContain("m7eh");
  });

  it("writes no close for a bd-native item, even when every GitHub item is closed", () => {
    expect(
      planSync({
        issues: [issue(9, { state: "CLOSED" })],
        prs: [],
        bd: [bd("kore-m7eh")],
      }),
    ).toEqual([]);
  });
});
