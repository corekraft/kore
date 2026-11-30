import { describe, expect, it } from "vitest";
import type { TwoWayDoorShare } from "../flow/index.js";
import { twoWayLines } from "./flow-ladder-two-way-print.js";

const HEAD =
  "Two-way door share, from each PR body's declared safety pattern (not a checker's verdict); reverts read from main's commits since 2026-11-08:";
const NONE = "  no merged change declares a two-way door yet";

/** A share with one week that had four merges, one of them declared a two-way door. */
const DECLARED: TwoWayDoorShare = {
  revertsFrom: "2026-11-08",
  merged: 4,
  declared: 1,
  reverted: 0,
  declaredTwoWayShare: 0.25,
  weeks: [
    {
      week: "2026-11-30",
      merged: 4,
      declared: 1,
      reverted: 0,
      declaredTwoWayShare: 0.25,
    },
  ],
};

describe("twoWayLines: the declared two-way door share as text (#2187)", () => {
  it("prints the heading, the overall share with its counts, and each week's share", () => {
    expect(twoWayLines(DECLARED)).toEqual([
      HEAD,
      "  1 of 4 merged declared two-way (25%); reverted 0",
      "  2026-11-30: 1 of 4 declared two-way (25%); reverted 0",
    ]);
  });

  it("says that no merged change declares a two-way door yet, instead of printing a zero share", () => {
    const share: TwoWayDoorShare = {
      ...DECLARED,
      declared: 0,
      declaredTwoWayShare: null,
      weeks: [
        {
          week: "2026-11-30",
          merged: 4,
          declared: 0,
          reverted: 0,
          declaredTwoWayShare: null,
        },
      ],
    };

    const lines = twoWayLines(share);

    expect(lines).toEqual([
      HEAD,
      NONE,
      "  2026-11-30: 0 of 4 declared two-way; reverted 0",
    ]);
    expect(lines.join("\n")).not.toContain("%");
  });
});

describe("twoWayLines: the weeks and the empty list (#2187)", () => {
  it("shows a week with merges but no declarations as zero of its merges, once another week declares one", () => {
    const share: TwoWayDoorShare = {
      ...DECLARED,
      merged: 3,
      declaredTwoWayShare: 1 / 3,
      weeks: [
        ...DECLARED.weeks,
        {
          week: "2026-12-07",
          merged: 2,
          declared: 0,
          reverted: 0,
          declaredTwoWayShare: 0,
        },
      ],
    };

    expect(twoWayLines(share).at(-1)).toBe(
      "  2026-12-07: 0 of 2 declared two-way (0%); reverted 0",
    );
  });

  it("rounds a share to a whole percentage and names the reverts of each week", () => {
    const share: TwoWayDoorShare = {
      ...DECLARED,
      merged: 3,
      reverted: 1,
      declaredTwoWayShare: 1 / 3,
      weeks: [
        {
          ...DECLARED.weeks[0]!,
          merged: 3,
          reverted: 1,
          declaredTwoWayShare: 1 / 3,
        },
      ],
    };

    expect(twoWayLines(share)).toEqual([
      HEAD,
      "  1 of 3 merged declared two-way (33%); reverted 1",
      "  2026-11-30: 1 of 3 declared two-way (33%); reverted 1",
    ]);
  });

  it("prints the heading and the none-declared line alone when no merge is listed", () => {
    expect(
      twoWayLines({
        revertsFrom: "2026-11-08",
        merged: 0,
        declared: 0,
        reverted: 0,
        declaredTwoWayShare: null,
        weeks: [],
      }),
    ).toEqual([HEAD, NONE]);
  });
});
