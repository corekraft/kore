import { beforeEach, describe, expect, it, vi } from "vitest";
import { firstTime, time } from "./github-waits.js";
import { measureAttribution, unstampedSpawns } from "./idea-metrics.js";
import { scopeOf, windowOf, inWindow } from "./scope.js";
import { newLife } from "./toil.js";
import {
  SCOPE,
  WINDOW,
  cover,
  coverIdea,
  ev,
  fakeLife,
  fakeTally,
  run,
  writer,
} from "./report-support.js";

vi.mock("./github-waits.js");
vi.mock("./idea-metrics.js");
vi.mock("./select.js");
vi.mock("./scope.js");
vi.mock("./tally.js");
vi.mock("./toil.js");

beforeEach(() => {
  vi.mocked(scopeOf).mockReturnValue(SCOPE);
  vi.mocked(windowOf).mockReturnValue(WINDOW);
  vi.mocked(time).mockImplementation((e) => Number(e.id));
  vi.mocked(inWindow).mockReturnValue(true);
  vi.mocked(newLife).mockReturnValue(fakeLife());
  cover(new Map());
  vi.mocked(unstampedSpawns).mockReturnValue({ total: 0, withReason: 0 });
});

describe("buildReport attribution", () => {
  it("tells attribution which events a stage claims and which come from a role, and every merge lookup finds only a pull request merge", () => {
    fakeTally();
    coverIdea(ev(1, "issue.opened", { number: 1 }));
    run([]);
    const checks = vi.mocked(measureAttribution).mock.calls[0]?.[4];
    expect(checks?.hasStage(writer(2, "pane.spawned"), undefined)).toBe(true);
    expect(
      checks?.hasStage(ev(3, "tool.start", { source: "github" }), undefined),
    ).toBe(false);
    expect(checks?.hasRole(writer(2, "pane.spawned"))).toBe(true);
    checks?.mergedAt([ev(4, "pr.merged")]);
    expect(firstTime).toHaveBeenCalledWith(
      [ev(4, "pr.merged")],
      expect.any(Function),
    );
    for (const [, isMerge] of vi.mocked(firstTime).mock.calls) {
      const merged = [isMerge(ev(4, "pr.merged")), isMerge(ev(5, "pr.opened"))];
      expect(merged).toEqual([true, false]);
    }
  });
});
