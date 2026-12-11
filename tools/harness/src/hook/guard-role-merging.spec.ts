import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  mergesPr,
  runsJudgeTool,
  withSubstitutions,
} from "./guard-role-merge.js";
import { pushesByTracking, pushesToMain } from "./guard-role-push.js";
import { takesRoute, takesWriterRoute } from "./guard-role-routes.js";
import { judgingSegment, mergingSegment } from "./guard-role-merging.js";

vi.mock("./guard-role-merge.js");
vi.mock("./guard-role-push.js");
vi.mock("./guard-role-routes.js");

const SEGMENTS = [["ls"], ["gh", "pr", "merge"], ["git", "push"]];
const CHECKS = [
  mergesPr,
  pushesToMain,
  takesRoute,
  takesWriterRoute,
  pushesByTracking,
];

beforeEach(() => {
  vi.mocked(withSubstitutions).mockReturnValue(SEGMENTS);
  for (const check of CHECKS) {
    vi.mocked(check).mockReturnValue(false);
  }
});

describe("mergingSegment: the first segment that merges, pushes to main or takes a route", () => {
  it("returns nothing when no check names a segment", () => {
    expect(mergingSegment("ls", "/repo")).toBeUndefined();
    expect(withSubstitutions).toHaveBeenCalledWith("ls");
  });

  it.each([
    ["mergesPr", mergesPr],
    ["pushesToMain", pushesToMain],
    ["takesRoute", takesRoute],
    ["takesWriterRoute", takesWriterRoute],
    ["pushesByTracking", pushesByTracking],
  ])("returns the segment %s names", (_name, check) => {
    vi.mocked(check).mockImplementation((segment) => segment[0] === "gh");

    expect(mergingSegment("ls", "/repo")).toEqual(["gh", "pr", "merge"]);
  });

  it("hands the worktree root to the tracking check", () => {
    mergingSegment("ls", "/repo");

    expect(pushesByTracking).toHaveBeenCalledWith(["ls"], "/repo");
  });
});

describe("judgingSegment: the first segment that runs a judge tool", () => {
  it("returns the segment the check names, and nothing when none is named", () => {
    vi.mocked(runsJudgeTool).mockImplementation(
      (segment) => segment[0] === "judge",
    );

    expect(judgingSegment([["ls"], ["judge", "merge"]])).toEqual([
      "judge",
      "merge",
    ]);
    expect(judgingSegment([["ls"]])).toBeUndefined();
  });
});
