import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult } from "./brief.js";
import { briefFixture } from "./brief-support.js";
import { parseVerdict, type DoorTests, type Verdict } from "./markers.js";
import { checkRoute, type RouteInput } from "./two-way-check.js";

vi.mock("./markers.js", () => ({ parseVerdict: vi.fn() }));

const ISSUE = 3359;
const ALL_PASS: DoorTests = {
  flagOrNoChange: true,
  revertable: true,
  noExternalEffect: true,
  destroysNothing: true,
};
const UNREADABLE = '<!-- decision-verdict {"brief":3359,"door":"maybe"} -->';
const PROSE = "The brief reads fine to me.";
const READABLE = "a readable verdict";
const READABLE_VERDICT: Verdict = {
  brief: ISSUE,
  counterArgument: "The order is wrong.",
  escalates: false,
  outsideProduct: false,
  door: "two-way",
  tests: ALL_PASS,
  digest: "a".repeat(64),
};

function brief(): BriefResult {
  return {
    brief: {
      ...briefFixture({ question: "Which comes first?", recommendation: "A" }),
      category: "other-reserved",
      default: { kind: "none" },
      tests: ALL_PASS,
    },
  };
}

function input(overrides: Partial<RouteInput> = {}): RouteInput {
  return {
    brief: brief(),
    matched: undefined,
    reserved: [],
    verdicts: [],
    issue: ISSUE,
    author: "writer",
    charterOn: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(parseVerdict).mockReset();
  vi.mocked(parseVerdict).mockImplementation((body) =>
    body === READABLE
      ? {
          writer: { role: "challenger", session: "challenge", model: "m" },
          verdict: READABLE_VERDICT,
        }
      : undefined,
  );
});

describe("checkRoute with a challenger verdict comment that cannot be read", () => {
  it("routes a brief that touches no hard limit one-way when the unreadable verdict flag is on", () => {
    const decision = checkRoute(
      input({ comments: [UNREADABLE], unreadableOn: true }),
    );

    expect(decision.route).toBe("one-way");
    expect(decision.reasons).toEqual([
      "a challenger's verdict comment on this brief or one it supersedes cannot be read, so it counts as doubt: remove that comment to clear it",
    ]);
  });

  it("still routes the same brief to the advisor when the unreadable verdict flag is off", () => {
    expect(checkRoute(input({ comments: [UNREADABLE] })).route).toBe("advisor");
    expect(
      checkRoute(input({ comments: [UNREADABLE], unreadableOn: false })).route,
    ).toBe("advisor");
  });

  it("ignores a comment with no verdict marker, flag on or off", () => {
    expect(
      checkRoute(input({ comments: [PROSE], unreadableOn: true })).route,
    ).toBe("advisor");
  });

  it("keeps a readable verdict out of the doubt rule", () => {
    expect(
      checkRoute(input({ comments: [READABLE], unreadableOn: true })).route,
    ).toBe("advisor");
  });

  it("counts an unreadable verdict beside a readable one as doubt", () => {
    const decision = checkRoute(
      input({ comments: [READABLE, UNREADABLE], unreadableOn: true }),
    );

    expect(decision.route).toBe("one-way");
  });

  it("does not change a brief the charter matcher already keeps with the owner", () => {
    const withFlag = checkRoute(
      input({
        matched: "destruction",
        comments: [UNREADABLE],
        unreadableOn: true,
      }),
    );
    const withoutFlag = checkRoute(
      input({ matched: "destruction", comments: [UNREADABLE] }),
    );

    expect(withFlag.route).toBe("one-way");
    expect(withoutFlag.route).toBe("one-way");
  });

  it("does not change routing with the charter matcher off, whatever the unreadable flag says", () => {
    const withFlag = checkRoute(
      input({ charterOn: false, comments: [UNREADABLE], unreadableOn: true }),
    );
    const withoutFlag = checkRoute(
      input({ charterOn: false, comments: [UNREADABLE] }),
    );

    expect(withFlag).toEqual(withoutFlag);
  });
});

const FORMS: readonly [string, string][] = [
  ["indented", `  ${UNREADABLE}`],
  ["quoted", `> ${UNREADABLE}`],
  ["byte-order-marked", `\uFEFF${UNREADABLE}`],
  [
    "without a space after the comment opener",
    UNREADABLE.replace("<!-- ", "<!--"),
  ],
];

describe("checkRoute reads the verdict marker at the start of a line, in any of its forms", () => {
  it.each(FORMS)("counts a %s verdict marker as doubt", (_form, body) => {
    expect(
      checkRoute(input({ comments: [body], unreadableOn: true })).route,
    ).toBe("one-way");
  });

  it("does not count the marker named in the middle of a sentence", () => {
    const note = `Note: the marker is <!-- decision-verdict in prose here.`;

    expect(
      checkRoute(input({ comments: [note], unreadableOn: true })).route,
    ).toBe("advisor");
  });
});

describe("checkRoute counts an unreadable verdict carried from the briefs a brief supersedes", () => {
  it("routes one-way on the carried doubt when the unreadable verdict flag is on", () => {
    const decision = checkRoute(
      input({ carriedUnreadable: [UNREADABLE], unreadableOn: true }),
    );

    expect(decision.route).toBe("one-way");
    expect(decision.reasons).toEqual([
      "a challenger's verdict comment on this brief or one it supersedes cannot be read, so it counts as doubt: remove that comment to clear it",
    ]);
  });

  it("ignores the carried doubt when the unreadable verdict flag is off", () => {
    expect(checkRoute(input({ carriedUnreadable: [UNREADABLE] })).route).toBe(
      "advisor",
    );
  });
});
