import { describe, expect, it } from "vitest";
import {
  buildWorkGraph,
  gateOf,
  measureOf,
  type IssueInput,
} from "../../src/plan/index.js";

// The graph builder, the critical path and the measure together, over real issue lists: no GitHub, no
// mocks. The unit spec checks each number's rule on plain graphs; this spec checks that the real chain
// feeds it.

const issue = (
  number: number,
  labels: readonly string[] = ["shape:impl"],
  options: Partial<IssueInput> = {},
): IssueInput => ({
  number,
  state: "open",
  labels: [...labels],
  body: "",
  blockedBy: [],
  ...options,
});

const measureAt = (issues: IssueInput[]) =>
  measureOf(buildWorkGraph(issues), issues);

describe("measure over real issues: chain depth", () => {
  it("counts the longest open chain the builder finds, and names its tickets in order", () => {
    const measure = measureAt([
      issue(1),
      issue(2, ["shape:impl"], { blockedBy: [1] }),
      issue(3, ["shape:impl"], { blockedBy: [2] }),
      issue(4, ["shape:impl"], { blockedBy: [3] }),
      issue(5),
    ]);
    expect(measure.depth).toBe(4);
    expect(measure.criticalPath).toEqual([1, 2, 3, 4]);
  });

  it("does not count a closed ticket in the chain, and has no depth while the open tickets loop", () => {
    expect(
      measureAt([
        issue(1, ["shape:impl"], { state: "closed" }),
        issue(2, ["shape:impl"], { blockedBy: [1] }),
        issue(3, ["shape:impl"], { blockedBy: [2] }),
      ]).criticalPath,
    ).toEqual([2, 3]);
    const loop = measureAt([
      issue(1, ["shape:impl"], { blockedBy: [2] }),
      issue(2, ["shape:impl"], { blockedBy: [1] }),
    ]);
    expect(loop.depth).toBeNull();
    expect(loop.criticalPath).toEqual([]);
  });
});

describe("measure over real issues: parallel items and live gates", () => {
  it("counts the open unblocked unassigned contracts and implementations, and the live gates on the path", () => {
    const measure = measureAt([
      issue(1),
      issue(2, ["shape:decision", "ready-for-human"], { blockedBy: [1] }),
      issue(3, ["shape:live-proof"], { blockedBy: [2] }),
      issue(4, ["shape:impl"], { blockedBy: [3] }),
      issue(5, ["shape:impl"], { assignees: ["junners"] }),
      issue(6, ["shape:contract"]),
    ]);
    expect(measure.criticalPath).toEqual([1, 2, 3, 4]);
    expect(measure.liveGateItems).toEqual([2, 3]);
    expect(measure.parallelItems).toEqual([1, 6]);
  });

  it("does not hold an item back for a hot-file link, since a shared file is not a dependency", () => {
    const measure = measureAt([
      issue(1),
      issue(2, ["shape:impl", "edge:hot-file"], { blockedBy: [1] }),
    ]);
    expect(measure.parallelItems).toEqual([1, 2]);
  });
});

describe("the gate over real issues", () => {
  it("meets the depth and live-gate targets of a three-ticket chain with one live proof, and passes", () => {
    const issues = [
      issue(1),
      issue(2, ["shape:live-proof"], { blockedBy: [1] }),
      issue(3, ["shape:impl"], { blockedBy: [2] }),
    ];
    const gate = gateOf(measureAt(issues));
    expect(gate.targets.map((target) => target.met)).toEqual([
      true,
      false,
      true,
    ]);
    expect(gate.metCount).toBe(2);
    expect(gate.passed).toBe(true);
  });
});
