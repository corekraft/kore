import { beforeEach, describe, expect, it, vi } from "vitest";
import { briefFixture } from "./brief-support.js";
import { decideDefault, type DefaultInput } from "./default-rule.js";
import { repliesSince } from "./default-replies.js";
import { briefDigest } from "./markers.js";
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

function input(onSilence: "dated" | "none"): DefaultInput {
  return {
    issue: 3272,
    now: "2026-11-30T10:00:01.000Z",
    postedAt: "2026-11-29T10:00:00.000Z",
    body: "brief body",
    brief: {
      brief: {
        ...briefFixture({ question: "Which first?", recommendation: "A" }),
        default:
          onSilence === "none"
            ? { kind: "none" }
            : { kind: "dated", option: "A", date: "2026-11-20" },
      },
    },
    paused: false,
    comments: [],
    matched: undefined,
    reserved: [],
    verdicts: [],
    author: "writer",
    twoWayOn: true,
    charterOn: true,
  };
}

beforeEach(() => {
  vi.mocked(decisionRoute).mockReturnValue({
    route: "advisor",
    audited: "advisor",
    reasons: ["the brief touches no hard limit"],
  });
  vi.mocked(briefDigest).mockReturnValue("c".repeat(64));
  vi.mocked(repliesSince).mockReturnValue([]);
});

describe("decideDefault with the charter matcher on", () => {
  it("takes the dated default of a brief that routes to the advisor", () => {
    expect(decideDefault(input("dated")).outcome).toBe("default");
  });

  it("waits, and hands nothing to the owner, for an advisor brief with no default", () => {
    expect(decideDefault(input("none")).outcome).toBe("wait");
  });
});
