import { describe, expect, it } from "vitest";
import type { MainCommit } from "./reverted-changes.js";
import { twoWayDoorShare, type MergedChange } from "./two-way-door-share.js";

const FROM = "2026-11-08";
/** Two Mondays, one week apart. */
const WEEK_ONE = new Date("2026-11-09T10:00:00Z");
const WEEK_TWO = new Date("2026-11-16T10:00:00Z");
const LATER = "2026-12-20T10:00:00Z";

/** A merged change: its merge commit is the sha a revert names, and its pattern is the one its body declares. */
function change(
  number: number,
  mergedAt: Date,
  safetyPattern: string | undefined,
): MergedChange {
  return {
    number,
    mergedAt,
    mergeCommit: String(number).padStart(40, "a"),
    ...(safetyPattern === undefined ? {} : { safetyPattern }),
  };
}

/** A commit on main that reverts one merged change, in git's revert message format. */
function revertOf(number: number, at: string): MainCommit {
  return {
    sha: `r${number}`.padEnd(40, "b"),
    at,
    message: `Revert "feat: thing (#${number})"\n\nThis reverts commit ${String(number).padStart(40, "a")}.`,
  };
}

describe("twoWayDoorShare: a merge that declares a two-way door (#2187)", () => {
  it("counts a merge that declares a two-way pattern as declared, and every merge in the denominator", () => {
    const share = twoWayDoorShare(
      [
        change(1, WEEK_ONE, "no-behaviour-change"),
        change(2, WEEK_ONE, "branch-by-abstraction"),
        change(3, WEEK_ONE, undefined),
      ],
      [],
      FROM,
    );

    expect(share.merged).toBe(3);
    expect(share.declared).toBe(1);
    expect(share.declaredTwoWayShare).toBeCloseTo(1 / 3);
    expect(share.weeks).toEqual([
      {
        week: "2026-11-09",
        merged: 3,
        declared: 1,
        reverted: 0,
        declaredTwoWayShare: 1 / 3,
      },
    ]);
  });

  it("counts each pattern on the two-way list, and no other", () => {
    const share = twoWayDoorShare(
      [
        change(1, WEEK_ONE, "feature-flagged"),
        change(2, WEEK_ONE, "dark-launched"),
        change(3, WEEK_ONE, "expand-contract"),
        change(4, WEEK_ONE, "branch-by-abstraction"),
      ],
      [],
      FROM,
    );

    expect(share.declared).toBe(3);
    expect(share.merged).toBe(4);
  });

  it("lists only the weeks that had a merge, oldest first", () => {
    const share = twoWayDoorShare(
      [
        change(3, new Date("2026-11-30T10:00:00Z"), "feature-flagged"),
        change(1, WEEK_ONE, "feature-flagged"),
      ],
      [],
      FROM,
    );

    expect(share.weeks.map((week) => week.week)).toEqual([
      "2026-11-09",
      "2026-11-30",
    ]);
  });

  it("states the day its reverts are read from, so the figure names its start", () => {
    const share = twoWayDoorShare([], [], FROM);

    expect(share).toEqual({
      revertsFrom: FROM,
      merged: 0,
      declared: 0,
      reverted: 0,
      declaredTwoWayShare: null,
      weeks: [],
    });
  });
});

describe("twoWayDoorShare: the share before and beside a declaration", () => {
  it("keeps the share null, not zero, while no merged change declares a two-way door", () => {
    const share = twoWayDoorShare(
      [
        change(1, WEEK_ONE, undefined),
        change(2, WEEK_TWO, "branch-by-abstraction"),
      ],
      [],
      FROM,
    );

    expect(share.declared).toBe(0);
    expect(share.declaredTwoWayShare).toBeNull();
    expect(share.weeks.map((week) => week.declaredTwoWayShare)).toEqual([
      null,
      null,
    ]);
    expect(share.weeks.map((week) => week.merged)).toEqual([1, 1]);
  });

  it("shows a week with merges but no declarations as zero of its merges once another week declares one", () => {
    const share = twoWayDoorShare(
      [
        change(1, WEEK_ONE, "no-behaviour-change"),
        change(2, WEEK_TWO, undefined),
        change(3, WEEK_TWO, undefined),
      ],
      [],
      FROM,
    );

    expect(share.weeks).toEqual([
      {
        week: "2026-11-09",
        merged: 1,
        declared: 1,
        reverted: 0,
        declaredTwoWayShare: 1,
      },
      {
        week: "2026-11-16",
        merged: 2,
        declared: 0,
        reverted: 0,
        declaredTwoWayShare: 0,
      },
    ]);
    expect(share.declaredTwoWayShare).toBeCloseTo(1 / 3);
  });
});

describe("twoWayDoorShare: reverts of two-way doors", () => {
  it("books a two-way door that a later revert undoes against its merge week, however late the revert lands", () => {
    const share = twoWayDoorShare(
      [change(1, WEEK_ONE, "no-behaviour-change")],
      [revertOf(1, LATER)],
      FROM,
    );

    expect(share.reverted).toBe(1);
    expect(share.weeks).toEqual([
      {
        week: "2026-11-09",
        merged: 1,
        declared: 1,
        reverted: 1,
        declaredTwoWayShare: 1,
      },
    ]);
  });

  it("does not count a revert of a merge that declared no two-way door", () => {
    const share = twoWayDoorShare(
      [
        change(1, WEEK_ONE, "no-behaviour-change"),
        change(2, WEEK_ONE, "branch-by-abstraction"),
      ],
      [revertOf(2, LATER)],
      FROM,
    );

    expect(share.reverted).toBe(0);
    expect(share.declared).toBe(1);
  });

  it("counts a two-way door reverted by two commits once, against its merge week", () => {
    const share = twoWayDoorShare(
      [change(1, WEEK_ONE, "no-behaviour-change")],
      [revertOf(1, "2026-11-20T10:00:00Z"), revertOf(1, LATER)],
      FROM,
    );

    expect(share.reverted).toBe(1);
  });
});
