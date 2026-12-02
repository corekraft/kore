import { beforeEach, describe, expect, it, vi } from "vitest";
import { weekOf } from "./ladder-climbs.js";
import { defaultShare, type DefaultShareInput } from "./default-share.js";

// The week of each day the cases use, as weekOf answers it: Mondays, in UTC.
vi.mock("./ladder-climbs.js", () => ({ weekOf: vi.fn() }));

const WEEK_OF_DAY: Record<string, string> = {
  "2026-10-05": "2026-10-05",
  "2026-11-10": "2026-11-09",
  "2026-11-17": "2026-11-16",
  "2026-11-18": "2026-11-16",
  "2026-11-19": "2026-11-16",
  "2026-11-24": "2026-11-23",
};

const at = (iso: string) => new Date(iso);

const NONE: DefaultShareInput = {
  defaulted: [],
  wouldDefault: [],
  closed: [],
  overturns: [],
  superseded: [],
};

beforeEach(() => {
  vi.mocked(weekOf).mockImplementation((time) => {
    const week = WEEK_OF_DAY[new Date(time).toISOString().slice(0, 10)];
    if (week === undefined) {
      throw new Error(`weekOf: no stubbed week for ${time}`);
    }
    return week;
  });
});

describe("defaultShare: the share closed by default, with no invented numbers", () => {
  it("reports no week and no share while no default is recorded, and counts no closure before one", () => {
    const share = defaultShare({
      ...NONE,
      closed: [{ number: 1, closedAt: at("2026-10-05T09:00:00Z") }],
    });

    expect(share).toEqual({
      defaulted: 0,
      answered: 0,
      wouldDefault: 0,
      reverted: 0,
      defaultShare: null,
      weeks: [],
    });
  });

  it("counts a decision closed by default over all decisions closed that week, each in its week of the default or closure", () => {
    const share = defaultShare({
      ...NONE,
      defaulted: [{ number: 10, at: at("2026-11-17T10:00:00Z") }],
      closed: [
        { number: 10, closedAt: at("2026-11-17T10:00:00Z") },
        { number: 11, closedAt: at("2026-11-18T10:00:00Z") },
        { number: 12, closedAt: at("2026-11-24T10:00:00Z") },
      ],
    });

    expect(share).toEqual({
      defaulted: 1,
      answered: 2,
      wouldDefault: 0,
      reverted: 0,
      defaultShare: 1 / 3,
      weeks: [
        {
          week: "2026-11-16",
          defaulted: 1,
          answered: 1,
          wouldDefault: 0,
          reverted: 0,
          defaultShare: 0.5,
        },
        {
          week: "2026-11-23",
          defaulted: 0,
          answered: 1,
          wouldDefault: 0,
          reverted: 0,
          defaultShare: 0,
        },
      ],
    });
  });
});

describe("defaultShare: audit would-defaults apart from both numbers", () => {
  it("leaves an audit would-default out of both numbers and reports it as a separate count", () => {
    const share = defaultShare({
      ...NONE,
      wouldDefault: [{ number: 20, at: at("2026-11-17T10:00:00Z") }],
      closed: [{ number: 21, closedAt: at("2026-11-18T10:00:00Z") }],
    });

    expect(share).toEqual({
      defaulted: 0,
      answered: 1,
      wouldDefault: 1,
      reverted: 0,
      defaultShare: 0,
      weeks: [
        {
          week: "2026-11-16",
          defaulted: 0,
          answered: 1,
          wouldDefault: 1,
          reverted: 0,
          defaultShare: 0,
        },
      ],
    });
  });

  it("gives a week with only audit would-defaults no share, rather than zero", () => {
    const share = defaultShare({
      ...NONE,
      defaulted: [{ number: 51, at: at("2026-11-17T10:00:00Z") }],
      wouldDefault: [{ number: 50, at: at("2026-11-24T10:00:00Z") }],
    });

    expect(share.weeks).toEqual([
      {
        week: "2026-11-16",
        defaulted: 1,
        answered: 0,
        wouldDefault: 0,
        reverted: 0,
        defaultShare: 1,
      },
      {
        week: "2026-11-23",
        defaulted: 0,
        answered: 0,
        wouldDefault: 1,
        reverted: 0,
        defaultShare: null,
      },
    ]);
  });
});

describe("defaultShare: reverts by week of default", () => {
  it("counts a default reverted by an owner's reply once, and never one whose only overturn came before the default", () => {
    const share = defaultShare({
      ...NONE,
      defaulted: [
        { number: 30, at: at("2026-11-17T10:00:00Z") },
        { number: 31, at: at("2026-11-17T10:00:00Z") },
      ],
      closed: [
        { number: 30, closedAt: at("2026-11-17T10:00:00Z") },
        { number: 31, closedAt: at("2026-11-17T10:00:00Z") },
      ],
      overturns: [
        { number: 30, at: at("2026-11-18T10:00:00Z") },
        { number: 30, at: at("2026-11-19T10:00:00Z") },
        { number: 31, at: at("2026-11-10T10:00:00Z") },
      ],
    });

    expect(share).toEqual({
      defaulted: 2,
      answered: 0,
      wouldDefault: 0,
      reverted: 1,
      defaultShare: 1,
      weeks: [
        {
          week: "2026-11-16",
          defaulted: 2,
          answered: 0,
          wouldDefault: 0,
          reverted: 1,
          defaultShare: 1,
        },
      ],
    });
  });

  it("counts a reverted default in its week of default, not the week its reversal came", () => {
    const share = defaultShare({
      ...NONE,
      defaulted: [{ number: 40, at: at("2026-11-10T10:00:00Z") }],
      overturns: [{ number: 40, at: at("2026-11-18T10:00:00Z") }],
    });

    expect(share.weeks).toEqual([
      {
        week: "2026-11-09",
        defaulted: 1,
        answered: 0,
        wouldDefault: 0,
        reverted: 1,
        defaultShare: 1,
      },
    ]);
    expect(share.reverted).toBe(1);
  });
});

describe("defaultShare: the first recorded default starts the weeks", () => {
  it("does not count a closure in a week before the first recorded default", () => {
    const share = defaultShare({
      ...NONE,
      defaulted: [{ number: 61, at: at("2026-11-17T10:00:00Z") }],
      closed: [
        { number: 60, closedAt: at("2026-10-05T09:00:00Z") },
        { number: 61, closedAt: at("2026-11-17T10:00:00Z") },
      ],
    });

    expect(share.answered).toBe(0);
    expect(share.defaultShare).toBe(1);
  });
});

describe("defaultShare: a superseded default counts as reverted", () => {
  const DEFAULTED_10 = { number: 10, at: at("2026-11-10T10:00:00Z") };

  it("counts a default reverted when a decision.superseded naming its issue comes after it, in its week of default", () => {
    const share = defaultShare({
      ...NONE,
      defaulted: [DEFAULTED_10],
      closed: [{ number: 10, closedAt: at("2026-11-10T10:00:00Z") }],
      superseded: [{ number: 10, at: at("2026-11-18T10:00:00Z") }],
    });

    expect(share.reverted).toBe(1);
    expect(share.weeks).toEqual([
      {
        week: "2026-11-09",
        defaulted: 1,
        answered: 0,
        wouldDefault: 0,
        reverted: 1,
        defaultShare: 1,
      },
    ]);
  });

  it("counts a default once when both a decision.superseded and an owner's overturn name it", () => {
    const share = defaultShare({
      ...NONE,
      defaulted: [DEFAULTED_10],
      overturns: [{ number: 10, at: at("2026-11-17T10:00:00Z") }],
      superseded: [{ number: 10, at: at("2026-11-18T10:00:00Z") }],
    });

    expect(share.reverted).toBe(1);
  });

  it("never counts a default whose decision.superseded came before it", () => {
    const share = defaultShare({
      ...NONE,
      defaulted: [DEFAULTED_10],
      superseded: [{ number: 10, at: at("2026-11-10T09:00:00Z") }],
    });

    expect(share.reverted).toBe(0);
  });

  it("never counts a default when the decision.superseded names a different decision", () => {
    const share = defaultShare({
      ...NONE,
      defaulted: [DEFAULTED_10],
      superseded: [{ number: 11, at: at("2026-11-18T10:00:00Z") }],
    });

    expect(share.reverted).toBe(0);
  });

  it("leaves an audit would-default superseded later out of the reverts, since it closed nothing", () => {
    const share = defaultShare({
      ...NONE,
      wouldDefault: [DEFAULTED_10],
      superseded: [{ number: 10, at: at("2026-11-18T10:00:00Z") }],
    });

    expect(share).toMatchObject({
      reverted: 0,
      wouldDefault: 1,
      weeks: [{ week: "2026-11-09", reverted: 0, wouldDefault: 1 }],
    });
  });

  it("starts no week from a decision.superseded alone, since only a default or a closure opens one", () => {
    const share = defaultShare({
      ...NONE,
      defaulted: [DEFAULTED_10],
      superseded: [{ number: 10, at: at("2026-11-18T10:00:00Z") }],
    });

    expect(share.weeks.map((week) => week.week)).toEqual(["2026-11-09"]);
  });
});
