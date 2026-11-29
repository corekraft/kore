import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult, DecisionBrief } from "./brief.js";
import {
  parseVerdict,
  type DoorTests,
  type Verdict,
  type Writer,
} from "./markers.js";
import { decisionRoute, type RouteInput } from "./two-way-check.js";

vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  parseVerdict: vi.fn(),
}));

// decisionRoute is the unit's gate over the real checkRoute: only the verdict parser is mocked, so each
// test reads the route the check computes and what the flag does to it (#2254, ADR 0191).

const ISSUE = 2254;
const AUTHOR = "decide-2254";
const ALL_PASS: DoorTests = {
  flagOrNoChange: true,
  revertable: true,
  noExternalEffect: true,
  destroysNothing: true,
};
const FLAG_OFF_REASON = "decision-two-way-check is off";

function brief(overrides: Partial<DecisionBrief> = {}): BriefResult {
  return {
    brief: {
      question: "Which store holds the backups?",
      category: "product-scope",
      options: ["A", "B"],
      evidence: ["#2222"],
      recommendation: "A",
      tests: ALL_PASS,
      reversibility: "Behind an off flag.",
      unblocks: [2264],
      default: { kind: "dated", option: "A", date: "2026-12-20" },
      ...overrides,
    },
  };
}

/** A two-way verdict body that parseVerdict reads back, from a challenger in or outside the product. */
function verdictBody(outsideProduct: boolean, session: string): string {
  return `${outsideProduct ? "outside" : "inside"} ${session}`;
}

function readVerdict(body: string): { writer: Writer; verdict: Verdict } {
  const [placement, session] = body.split(" ");
  const writer: Writer = {
    role: "challenger",
    session: session ?? "",
    model: "claude-sonnet-5-5",
  };
  return {
    writer,
    verdict: {
      brief: ISSUE,
      counterArgument: "The flag still ships the dead path.",
      escalates: false,
      outsideProduct: placement === "outside",
      digest: "a".repeat(64),
      door: "two-way",
      tests: ALL_PASS,
    },
  };
}

/** A question whose brief passes every check, with a challenger in and one outside the product on record. */
function passing(overrides: Partial<RouteInput> = {}): RouteInput {
  return {
    brief: brief(),
    matched: undefined,
    reserved: ["product-scope", "architecture"],
    verdicts: [
      verdictBody(false, "challenge-in"),
      verdictBody(true, "challenge-out"),
    ],
    issue: ISSUE,
    author: AUTHOR,
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseVerdict).mockImplementation((body) => readVerdict(body));
});

describe("decisionRoute with the two-way check on", () => {
  it("returns the check's two-way route as the route, and as the audited one", () => {
    const route = decisionRoute(passing(), true);

    expect(route.route).toBe("two-way");
    expect(route.audited).toBe("two-way");
  });

  it("returns the check's one-way route as it is, since the flag only ever closes path b", () => {
    const route = decisionRoute(
      passing({
        verdicts: [verdictBody(false, "challenge-in")],
      }),
      true,
    );

    expect(route.route).toBe("one-way");
    expect(route.audited).toBe("one-way");
    expect(route.reasons.join("\n")).toContain("no outside-product challenger");
  });
});

describe("decisionRoute with the two-way check off", () => {
  it("routes a two-way door one-way, and keeps the check's route as audited", () => {
    const route = decisionRoute(passing(), false);

    expect(route.route).toBe("one-way");
    expect(route.audited).toBe("two-way");
  });

  it("says in its reasons that the check is off, beside the check's own reasons", () => {
    const route = decisionRoute(passing(), false);

    expect(route.reasons.join("\n")).toContain(FLAG_OFF_REASON);
    expect(route.reasons.join("\n")).toContain(
      "all four tests pass, the matcher names no reserved category",
    );
  });

  it("keeps a one-way door one-way, with the check's route as audited", () => {
    const route = decisionRoute(passing({ matched: "destruction" }), false);

    expect(route.route).toBe("one-way");
    expect(route.audited).toBe("one-way");
    expect(route.reasons.join("\n")).not.toContain(FLAG_OFF_REASON);
  });

  it("keeps a question in no reserved category with the advisor, which is not path b", () => {
    const route = decisionRoute(
      {
        brief: undefined,
        matched: undefined,
        reserved: [],
        verdicts: [],
        issue: ISSUE,
        author: AUTHOR,
      },
      false,
    );

    expect(route.route).toBe("advisor");
    expect(route.audited).toBe("advisor");
  });
});
