import { describe, expect, it } from "vitest";
import {
  FACTORY_DEPS,
  FACTORY_ISSUES,
  FACTORY_PRS,
  expediteSet,
  isOwnerGated,
  issueDescription,
  laneOf,
  prDescription,
  prRefs,
  priorityOf,
} from "./placement.js";

describe("lane placement by label", () => {
  it("places an item by its plan18-<topic> label", () => {
    expect(laneOf(2000, ["plan18-graph", "ready-for-agent"])).toBe(
      "plan18-graph",
    );
  });

  it("gives a product-<name> label precedence over a plan18 label", () => {
    expect(laneOf(2000, ["plan18-graph", "product-backup"])).toBe(
      "product-backup",
    );
  });

  it("places a factory issue in the factory lane when no lane label names it", () => {
    expect(laneOf(1988, ["ready-for-agent"])).toBe("factory");
  });

  it("does not place an unlabelled item", () => {
    expect(laneOf(2000, ["ready-for-agent", "plan-18"])).toBeUndefined();
  });

  it("takes the first label in sorted order when two lane labels of one kind exist", () => {
    expect(laneOf(2000, ["plan18-measure", "plan18-decide"])).toBe(
      "plan18-decide",
    );
  });
});

describe("the factory set", () => {
  it("declares the factory issues and PRs once, with their order", () => {
    expect([...FACTORY_ISSUES].sort((a, b) => a - b)).toEqual([
      1988, 1989, 2019, 2020, 2021, 2022, 2023,
    ]);
    expect([...FACTORY_PRS]).toEqual([1983]);
    expect(FACTORY_DEPS[2020]).toEqual(["kore-2019"]);
    expect(FACTORY_DEPS[1988]).toEqual(["kore-pr1983"]);
  });
});

describe("priority mapping", () => {
  it("gives a PR P0", () => {
    expect(priorityOf({ pr: true, owner: false, expedite: false })).toBe(0);
  });

  it("gives an owner-gated ticket P1", () => {
    expect(priorityOf({ pr: false, owner: true, expedite: false })).toBe(1);
  });

  it("gives an expedite ticket P1", () => {
    expect(priorityOf({ pr: false, owner: false, expedite: true })).toBe(1);
  });

  it("gives a plain ticket P2", () => {
    expect(priorityOf({ pr: false, owner: false, expedite: false })).toBe(2);
  });
});

describe("owner-gated tickets", () => {
  it("counts ready-for-human and needs-info as owner-gated", () => {
    expect(isOwnerGated(["ready-for-human"])).toBe(true);
    expect(isOwnerGated(["needs-info", "plan-18"])).toBe(true);
  });

  it("does not count a ready-for-agent ticket as owner-gated", () => {
    expect(isOwnerGated(["ready-for-agent"])).toBe(false);
  });
});

describe("expedite", () => {
  const plan18 = (number: number, blockedBy: number[] = []) => ({
    number,
    labels: ["plan-18"],
    blockedBy: blockedBy.map((b) => ({ number: b, state: "OPEN" as const })),
  });

  it("expedites a plan-18 ticket that gates three open tickets, transitively", () => {
    const nodes = [plan18(1), plan18(2, [1]), plan18(3, [2]), plan18(4, [3])];
    expect([...expediteSet(nodes)]).toEqual([1]);
  });

  it("does not expedite a ticket that gates only two", () => {
    expect([
      ...expediteSet([plan18(1), plan18(2, [1]), plan18(3, [1])]),
    ]).toEqual([]);
  });

  it("counts only open blockers and only plan-18 tickets", () => {
    const closed = {
      number: 5,
      labels: ["plan-18"],
      blockedBy: [{ number: 6, state: "CLOSED" as const }],
    };
    const other = { number: 7, labels: ["ready-for-agent"], blockedBy: [] };
    const gate = {
      number: 6,
      labels: ["plan-18"],
      blockedBy: [],
    };
    const nodes = [
      closed,
      other,
      gate,
      {
        number: 8,
        labels: ["plan-18"],
        blockedBy: [{ number: 6, state: "OPEN" as const }],
      },
      {
        number: 9,
        labels: ["plan-18"],
        blockedBy: [{ number: 6, state: "OPEN" as const }],
      },
    ];
    expect([...expediteSet(nodes)]).toEqual([]);
  });

  it("terminates on a cycle", () => {
    const nodes = [plan18(1, [2]), plan18(2, [1])];
    expect(() => expediteSet(nodes)).not.toThrow();
  });
});

describe("descriptions", () => {
  it("says an owner-gated ticket waits on the owner and names the bd status to set", () => {
    const text = issueDescription(12, true);
    expect(text).toContain("https://github.com/corekraft/kore/issues/12");
    expect(text).toContain("--status blocked");
  });

  it("leaves the owner step out of a plain ticket's description", () => {
    expect(issueDescription(12, false)).not.toContain("--status blocked");
  });

  it("tells a PR behind main to merge origin/main", () => {
    expect(prDescription(30, "BEHIND")).toContain(
      "merge origin/main into the branch, push, pr check",
    );
  });

  it("tells a PR with conflicts to fix them before anything else", () => {
    expect(prDescription(30, "DIRTY")).toContain("fix conflicts");
  });

  it("tells any other PR to wait for the judge", () => {
    expect(prDescription(30, "CLEAN")).toContain(
      "coordinator runs judge merge",
    );
  });
});

describe("PR references", () => {
  it("reads every Refs, Closes and Fixes number in a PR body", () => {
    expect(prRefs("Refs #12\nCloses #34\nFixes #5")).toEqual([12, 34, 5]);
  });

  it("does not read a lowercase keyword, as the reference script does not", () => {
    expect(prRefs("fixes #5")).toEqual([]);
  });

  it("finds no reference in a body without one", () => {
    expect(prRefs("Just a change.")).toEqual([]);
  });
});
