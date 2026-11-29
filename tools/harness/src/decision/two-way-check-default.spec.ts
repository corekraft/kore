import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult, DecisionBrief } from "./brief.js";
import { checkRoute, type RouteDecision } from "./two-way-check.js";
import {
  parseVerdict,
  type DoorTests,
  type Verdict,
  type Writer,
} from "./markers.js";

vi.mock("./markers.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markers.js")>()),
  parseVerdict: vi.fn(),
}));

/** The default cases of the two-way check (#2410): a brief with no default, or no default date, routes one-way. */

interface Parsed {
  readonly writer: Writer;
  readonly verdict: Verdict;
}

const ISSUE = 2410;
const AUTHOR = "decide-2410";
const DIGEST = "b".repeat(64);

const ALL_PASS: DoorTests = {
  flagOrNoChange: true,
  revertable: true,
  noExternalEffect: true,
  destroysNothing: true,
};

/** A brief that passes every check but the default under test: four ticked tests, a dated default. */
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

/** A two-way verdict from a challenger other than the author, in the product or outside it. */
function twoWay(outsideProduct: boolean, session: string): Parsed {
  return {
    writer: { role: "challenger", session, model: "claude-sonnet-5-5" },
    verdict: {
      brief: ISSUE,
      counterArgument: "The flag still ships the dead path.",
      escalates: false,
      outsideProduct,
      digest: DIGEST,
      door: "two-way",
      tests: ALL_PASS,
    },
  };
}

const RECORD: readonly Parsed[] = [
  twoWay(false, "challenge-2410"),
  twoWay(true, "challenge-2410-outside"),
];

/** Runs the check over the brief with both two-way verdicts on record, so only the default can route it one-way. */
function route(parsed: BriefResult): RouteDecision {
  const verdicts = RECORD.map((_, index) => `verdict body ${index}`);
  vi.mocked(parseVerdict).mockImplementation(
    (body) => RECORD[verdicts.indexOf(body)],
  );
  return checkRoute({
    brief: parsed,
    matched: undefined,
    reserved: ["product-scope", "architecture"],
    verdicts,
    issue: ISSUE,
    author: AUTHOR,
  });
}

beforeEach(() => {
  vi.mocked(parseVerdict).mockReset();
});

describe("a brief with no default", () => {
  it("routes one-way, with its reason, when the default is none, even with four ticked tests and a two-way verdict on each side", () => {
    expect(route(brief({ default: { kind: "none" } }))).toEqual({
      route: "one-way",
      reasons: [
        "the recommended default is none, so it routes one-way: a two-way door needs a default and its date",
      ],
    });
  });

  it("names the missing default beside every other failed check", () => {
    expect(
      route(
        brief({
          default: { kind: "none" },
          tests: { ...ALL_PASS, revertable: false },
        }),
      ),
    ).toEqual({
      route: "one-way",
      reasons: [
        "the recommended default is none, so it routes one-way: a two-way door needs a default and its date",
        "the two-way-door test revertable is unticked",
      ],
    });
  });
});

describe("a brief with a default but no date", () => {
  it.each(["", "soon"])(
    "routes one-way, with its reason, when the date is %j, not YYYY-MM-DD",
    (date) => {
      expect(
        route(brief({ default: { kind: "dated", option: "A", date } })),
      ).toEqual({
        route: "one-way",
        reasons: [
          "the recommended default has no date, so it routes one-way: write the date it takes effect as YYYY-MM-DD",
        ],
      });
    },
  );
});

describe("a brief with a dated default", () => {
  it("still routes two-way when the default names an option and a real date", () => {
    expect(route(brief()).route).toBe("two-way");
  });
});
