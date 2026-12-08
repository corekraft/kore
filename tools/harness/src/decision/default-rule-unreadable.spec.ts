import { beforeEach, describe, expect, it, vi } from "vitest";
import { briefFixture } from "./brief-support.js";
import { decideDefault, type DefaultInput } from "./default-rule.js";
import { repliesSince } from "./default-replies.js";
import { briefDigest, parseVerdict } from "./markers.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("./default-replies.js", () => ({ repliesSince: vi.fn() }));
vi.mock("./default-screen.js", () => ({
  screenOn: vi.fn(),
  screenedFor: vi.fn(),
  screenHold: vi.fn(),
}));
vi.mock("./markers.js", () => ({
  parseVerdict: vi.fn(),
  briefDigest: vi.fn(),
}));
vi.mock("./two-way-route.js", () => ({ decisionRoute: vi.fn() }));
vi.mock("./no-default-advisor.js", () => ({
  advisorTakesNoDefault: vi.fn(() => false),
  NO_DEFAULT_ADVISOR_REASON: "the advisor decides it",
}));

const UNREADABLE = '<!-- decision-verdict {"brief":3359,"door":"maybe"} -->';

function input(overrides: Partial<DefaultInput> = {}): DefaultInput {
  return {
    issue: 3359,
    now: "2026-12-05T10:00:01.000Z",
    postedAt: "2026-12-04T10:00:00.000Z",
    body: "brief body",
    brief: {
      brief: {
        ...briefFixture({ question: "Which first?", recommendation: "A" }),
        default: { kind: "dated", option: "A", date: "2026-12-05" },
      },
    },
    paused: false,
    comments: [],
    matched: undefined,
    reserved: [],
    verdicts: [UNREADABLE],
    author: "writer",
    twoWayOn: true,
    charterOn: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(decisionRoute).mockReturnValue({
    route: "advisor",
    audited: "advisor",
    reasons: [],
  });
  vi.mocked(briefDigest).mockReturnValue("c".repeat(64));
  vi.mocked(parseVerdict).mockReturnValue(undefined);
  vi.mocked(repliesSince).mockReturnValue([]);
});

describe("decideDefault passes a challenger verdict comment that cannot be read to the router", () => {
  it("hands the unreadable body and the flag to the router when the unreadable verdict flag is on", () => {
    decideDefault(input({ unreadableOn: true }));

    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        comments: [UNREADABLE],
        charterOn: true,
        unreadableOn: true,
      }),
      true,
    );
  });

  it("hands the router the same input as main when the unreadable verdict flag is off", () => {
    decideDefault(input());

    const passed = vi.mocked(decisionRoute).mock.calls[0]?.[0];
    expect(passed).not.toHaveProperty("comments");
    expect(passed).not.toHaveProperty("unreadableOn");
  });

  it("does not take the default when the router keeps the brief with the owner", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "one-way",
      audited: "one-way",
      reasons: [
        "a challenger's verdict comment on this brief or one it supersedes cannot be read, so it counts as doubt: remove that comment to clear it",
      ],
    });

    expect(decideDefault(input({ unreadableOn: true })).outcome).toBe(
      "one-way",
    );
  });

  it("hands the unreadable verdicts of the briefs it supersedes to the router as carried doubt", () => {
    decideDefault(
      input({
        unreadableOn: true,
        carried: { from: 3300, verdicts: [], unreadable: [UNREADABLE] },
      }),
    );

    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({ carriedUnreadable: [UNREADABLE] }),
      true,
    );
  });
});

const DOUBT =
  "a challenger's verdict comment on this brief or one it supersedes cannot be read, so it counts as doubt: remove that comment to clear it";
const HARD = "the matcher names destruction, which is reserved";

describe("decideDefault leaves no wait label on a brief whose only doubt is an unreadable verdict", () => {
  it("is one-way and unlabelled, so removing the comment returns the brief to its default", () => {
    vi.mocked(decisionRoute).mockImplementation((route) =>
      route.unreadableOn === true
        ? { route: "one-way", audited: "one-way", reasons: [DOUBT] }
        : { route: "advisor", audited: "advisor", reasons: [] },
    );

    expect(decideDefault(input({ unreadableOn: true }))).toEqual({
      outcome: "one-way",
      reasons: [DOUBT],
      unlabelled: true,
    });
  });

  it("keeps the wait label when a hard limit routes the brief one-way as well", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "one-way",
      audited: "one-way",
      reasons: [HARD, DOUBT],
    });

    expect(
      decideDefault(input({ unreadableOn: true, matched: "destruction" })),
    ).toEqual({ outcome: "one-way", reasons: [HARD, DOUBT] });
  });

  it("is unlabelled, with the doubt as its reason, for a brief with no default whose only doubt is an unreadable verdict", () => {
    vi.mocked(decisionRoute).mockImplementation((route) =>
      route.unreadableOn === true
        ? { route: "one-way", audited: "one-way", reasons: [DOUBT] }
        : { route: "advisor", audited: "advisor", reasons: [] },
    );
    const noDefault = input({
      unreadableOn: true,
      brief: {
        brief: {
          ...briefFixture({ question: "Which first?", recommendation: "A" }),
          default: { kind: "none" },
        },
      },
    });

    expect(decideDefault(noDefault)).toEqual({
      outcome: "one-way",
      reasons: [DOUBT],
      unlabelled: true,
    });
  });
});

describe("decideDefault keeps the stale-verdict reason for a brief's own round carrying a doubt", () => {
  const STALE = "stale verdict";
  const CHANGED =
    "the brief changed since its verdicts, so they no longer cover it";

  beforeEach(() => {
    vi.mocked(parseVerdict).mockImplementation((body) =>
      body === STALE
        ? ({
            writer: { role: "challenger", session: "challenge", model: "m" },
            verdict: { brief: 3359, digest: "0".repeat(64), door: "one-way" },
          } as never)
        : undefined,
    );
    vi.mocked(decisionRoute).mockImplementation((route) =>
      route.unreadableOn === true
        ? { route: "one-way", audited: "one-way", reasons: [DOUBT] }
        : { route: "advisor", audited: "advisor", reasons: [] },
    );
  });

  it("says the brief changed when its own round carries the doubt", () => {
    const outcome = decideDefault(
      input({
        unreadableOn: true,
        verdicts: [STALE],
        carried: { from: 3359, verdicts: [], unreadable: [UNREADABLE] },
      }),
    );

    expect(outcome.reasons).toContain(CHANGED);
  });

  it("still leaves the changed reason out for a round carried from an earlier brief", () => {
    const outcome = decideDefault(
      input({
        unreadableOn: true,
        verdicts: [STALE],
        carried: { from: 3300, verdicts: [], unreadable: [UNREADABLE] },
      }),
    );

    expect(outcome.reasons).not.toContain(CHANGED);
  });
});
