import { describe, expect, it, vi } from "vitest";
import type { BriefResult } from "./brief.js";
import { briefFixture } from "./brief-support.js";
import { parseVerdict, type DoorTests, type Verdict } from "./markers.js";
import { checkRoute, type RouteInput } from "./two-way-check.js";

vi.mock("./markers.js", () => ({ parseVerdict: vi.fn() }));

const ISSUE = 3272;
const ALL_PASS: DoorTests = {
  flagOrNoChange: true,
  revertable: true,
  noExternalEffect: true,
  destroysNothing: true,
};

function brief(tests: DoorTests = ALL_PASS): BriefResult {
  return {
    brief: {
      ...briefFixture({ question: "Which comes first?", recommendation: "A" }),
      category: "other-reserved",
      default: { kind: "none" },
      tests,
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

function challenged(door: "two-way" | "one-way", escalates: boolean) {
  const common = {
    brief: ISSUE,
    counterArgument: "The order is wrong.",
    escalates,
    outsideProduct: false,
    digest: "a".repeat(64),
  };
  const verdict: Verdict =
    door === "one-way"
      ? { ...common, door }
      : { ...common, door, tests: ALL_PASS };
  return {
    writer: { role: "challenger", session: "challenge", model: "sonnet" },
    verdict,
  };
}

describe("checkRoute with the charter matcher on", () => {
  it("sends a brief that touches no hard limit to the advisor, whatever its category and default", () => {
    expect(checkRoute(input()).route).toBe("advisor");
  });

  it("keeps a brief the hard-limit matcher names with the owner", () => {
    expect(checkRoute(input({ matched: "destruction" })).route).toBe("one-way");
  });

  it.each(["noExternalEffect", "destroysNothing"] as const)(
    "keeps a brief whose %s test is unticked with the owner",
    (test) => {
      const parsed = brief({ ...ALL_PASS, [test]: false });

      expect(checkRoute(input({ brief: parsed })).route).toBe("one-way");
    },
  );

  it.each([
    ["escalates", "two-way", true],
    ["says one-way", "one-way", false],
  ] as const)(
    "keeps a brief with the owner when a challenger %s",
    (_name, door, escalates) => {
      vi.mocked(parseVerdict).mockReturnValue(challenged(door, escalates));

      expect(checkRoute(input({ verdicts: ["a verdict"] })).route).toBe(
        "one-way",
      );
    },
  );
});
