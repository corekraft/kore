import { beforeEach, describe, expect, it, vi } from "vitest";
import { weekOf } from "./ladder-climbs.js";
import { revertedChanges, type MainCommit } from "./reverted-changes.js";
import { twoWayDoorShare, type MergedChange } from "./two-way-door-share.js";

// The week of a merge and the reverts of merged changes are the two collaborators this unit calls;
// both are stubbed (ADR 0098), so these specs assert only how twoWayDoorShare buckets and counts what they return.
vi.mock("./ladder-climbs.js", () => ({ weekOf: vi.fn() }));
vi.mock("./reverted-changes.js", () => ({ revertedChanges: vi.fn() }));

const FROM = "2026-11-08";
/** Three Mondays, the first two a week apart, the third three weeks on. */
const WEEK_ONE = new Date("2026-11-09T10:00:00Z");
const WEEK_TWO = new Date("2026-11-16T10:00:00Z");
const WEEK_FIVE = new Date("2026-11-30T10:00:00Z");
const LATER = "2026-12-20T10:00:00Z";

/** The week each merge time falls in, as the stubbed weekOf reports it. */
const WEEK_OF = new Map<number, string>([
  [WEEK_ONE.getTime(), "2026-11-09"],
  [WEEK_TWO.getTime(), "2026-11-16"],
  [WEEK_FIVE.getTime(), "2026-11-30"],
]);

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

/** A stubbed revert list that reverts every pull request it is handed, each in its merge week. */
function revertEveryPullHanded(): void {
  vi.mocked(revertedChanges).mockImplementation((pulls) =>
    pulls.map((pull) => ({
      number: pull.number,
      week: WEEK_OF.get(Date.parse(pull.mergedAt)) ?? "unstubbed",
      revertedBy: "r",
    })),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(weekOf).mockImplementation((time) => {
    const week = WEEK_OF.get(time);
    if (week === undefined) {
      throw new Error(`weekOf: no stubbed week for ${time}`);
    }
    return week;
  });
  vi.mocked(revertedChanges).mockReturnValue([]);
});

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
        change(3, WEEK_FIVE, "feature-flagged"),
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
  it("books a two-way door that a revert undoes against the merge week revertedChanges gives it", () => {
    vi.mocked(revertedChanges).mockReturnValue([
      { number: 1, week: "2026-11-09", revertedBy: "r1" },
    ]);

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
    revertEveryPullHanded();

    // The stub reverts every pull request it is handed, so only the declared change (#1) can count:
    // the undeclared change (#2, reverted on main) must never reach revertedChanges.
    const share = twoWayDoorShare(
      [
        change(1, WEEK_ONE, "no-behaviour-change"),
        change(2, WEEK_ONE, "branch-by-abstraction"),
      ],
      [revertOf(2, LATER)],
      FROM,
    );

    expect(share.reverted).toBe(1);
    expect(share.declared).toBe(1);
  });

  it("hands revertedChanges only the two-way doors, with the merge sha and time each one names", () => {
    const merged = [
      change(1, WEEK_ONE, "no-behaviour-change"),
      change(2, WEEK_TWO, "feature-flagged"),
      change(3, WEEK_TWO, undefined),
    ];
    const commits = [revertOf(3, LATER)];

    twoWayDoorShare(merged, commits, FROM);

    expect(revertedChanges).toHaveBeenCalledWith(
      [
        {
          number: 1,
          mergedAt: WEEK_ONE.toISOString(),
          mergeCommit: String(1).padStart(40, "a"),
        },
        {
          number: 2,
          mergedAt: WEEK_TWO.toISOString(),
          mergeCommit: String(2).padStart(40, "a"),
        },
      ],
      commits,
    );
  });
});

describe("twoWayDoorShare: reverted two-way doors by week", () => {
  it("books each reverted two-way door in its own merge week and counts it in the overall total", () => {
    vi.mocked(revertedChanges).mockReturnValue([
      { number: 1, week: "2026-11-09", revertedBy: "r1" },
      { number: 2, week: "2026-11-16", revertedBy: "r2" },
    ]);

    const share = twoWayDoorShare(
      [
        change(1, WEEK_ONE, "no-behaviour-change"),
        change(2, WEEK_TWO, "no-behaviour-change"),
        change(3, WEEK_TWO, "no-behaviour-change"),
      ],
      [],
      FROM,
    );

    expect(share.reverted).toBe(2);
    expect(share.weeks.map((week) => [week.week, week.reverted])).toEqual([
      ["2026-11-09", 1],
      ["2026-11-16", 1],
    ]);
  });
});
