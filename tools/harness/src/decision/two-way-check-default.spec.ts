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

describe("verdicts carried from a superseded brief", () => {
  function carried(carriedFrom: number | undefined): RouteDecision {
    const verdicts = RECORD.map((_, index) => `verdict body ${index}`);
    vi.mocked(parseVerdict).mockImplementation(
      (body) => RECORD[verdicts.indexOf(body)],
    );
    return checkRoute({
      brief: brief(),
      matched: undefined,
      reserved: ["product-scope", "architecture"],
      verdicts,
      issue: ISSUE + 1,
      author: AUTHOR,
      ...(carriedFrom === undefined ? {} : { carriedFrom }),
    });
  }

  it("count for the new brief when it names the brief they were given on", () => {
    expect(carried(ISSUE).route).toBe("two-way");
  });

  it("do not count when no brief is named", () => {
    expect(carried(undefined).route).toBe("one-way");
  });
});
