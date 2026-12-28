import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult } from "./brief.js";
import { parseBrief } from "./brief.js";
import { briefFixture } from "./brief-support.js";
import { matchedParts } from "./matched-text.js";
import { matchedByParts } from "./matcher.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { checkRoute, type RouteDecision } from "./two-way-check.js";
import { checkVerdictRoute } from "./verdict-route.js";

const MATCHED_PARTS = { question: "", other: ["the matched text"] };

vi.mock("./brief.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./brief.js")>()),
  parseBrief: vi.fn(),
}));
vi.mock("./matched-text.js", () => ({ matchedParts: vi.fn() }));
vi.mock("./matcher.js", () => ({
  matchedByParts: vi.fn(),
}));
vi.mock("./two-way-check.js", () => ({
  challengerTextOf: () => [],
  checkRoute: vi.fn(),
}));

const ISSUE = 2254;
const AUTHOR = "decide-2254";
const BRIEF = "the brief issue body as GitHub holds it";
const PRIOR = "a verdict already on the issue";
const PARSED: BriefResult = {
  brief: briefFixture({
    question: "Which store holds the backups?",
    recommendation: "A",
  }),
};
const INPUT = {
  briefBody: BRIEF,
  issue: ISSUE,
  author: AUTHOR,
  verdicts: [PRIOR],
};

function decided(route: RouteDecision["route"]): RouteDecision {
  return { route, reasons: [] };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseBrief).mockReturnValue(PARSED);
  vi.mocked(matchedParts).mockReturnValue(MATCHED_PARTS);
  vi.mocked(matchedByParts).mockReturnValue(undefined);
  vi.mocked(checkRoute).mockReturnValue(decided("two-way"));
});

describe("checkVerdictRoute: what the matcher reads", () => {
  it("matches the brief's question and recommendation, the text a brief decides on", () => {
    checkVerdictRoute(INPUT);

    expect(matchedByParts).toHaveBeenCalledWith(MATCHED_PARTS, undefined);
  });

  it("matches nothing when the brief does not parse, and the check then routes it one-way", () => {
    vi.mocked(parseBrief).mockReturnValue({
      missing: [{ field: "default", reason: "it has no date" }],
    });

    checkVerdictRoute(INPUT);

    expect(matchedByParts).not.toHaveBeenCalled();
    expect(checkRoute).toHaveBeenCalledWith(
      expect.objectContaining({ matched: undefined }),
    );
  });
});

describe("checkVerdictRoute: what the route check is given", () => {
  it("checks the parsed brief, the reserved list in force, the verdicts and the author against the issue", () => {
    checkVerdictRoute(INPUT);

    expect(checkRoute).toHaveBeenCalledWith({
      brief: PARSED,
      matched: undefined,
      reserved: RESERVED_CATEGORIES.map((entry) => entry.category),
      verdicts: [PRIOR],
      issue: ISSUE,
      author: AUTHOR,
    });
  });

  it("passes the matcher's name on to the check", () => {
    vi.mocked(matchedByParts).mockReturnValue("destruction");

    checkVerdictRoute(INPUT);

    expect(checkRoute).toHaveBeenCalledWith(
      expect.objectContaining({ matched: "destruction" }),
    );
  });
});

describe("checkVerdictRoute: the door it gives", () => {
  it("is two-way when the check says two-way", () => {
    expect(checkVerdictRoute(INPUT)).toBe("two-way");
  });

  it.each(["one-way", "advisor"] as const)(
    "is one-way when the check says %s, so a route that is not two-way fails closed",
    (route) => {
      vi.mocked(checkRoute).mockReturnValue(decided(route));

      expect(checkVerdictRoute(INPUT)).toBe("one-way");
    },
  );
});

describe("checkVerdictRoute with the charter matcher on", () => {
  it("records an advisor-routed brief as a two-way door, never as one-way", () => {
    vi.mocked(parseBrief).mockReturnValue(PARSED);
    vi.mocked(checkRoute).mockReturnValue(decided("advisor"));

    expect(checkVerdictRoute({ ...INPUT, charterOn: true })).toBe("two-way");
    expect(checkVerdictRoute(INPUT)).toBe("one-way");
  });

  it("gives a one-way door to a brief whose question field the matcher reads as hold all", () => {
    const holdAll = "May we act while hold all stands";
    vi.mocked(parseBrief).mockReturnValue({
      brief: briefFixture({ question: holdAll, recommendation: "A" }),
    });
    vi.mocked(matchedParts).mockImplementation((_body, brief) => ({
      question: brief.question,
      other: [""],
    }));
    vi.mocked(matchedByParts).mockImplementation(({ question }) =>
      question === holdAll ? "charter" : undefined,
    );
    vi.mocked(checkRoute).mockImplementation(({ matched }) =>
      decided(matched === "charter" ? "one-way" : "two-way"),
    );

    expect(checkVerdictRoute({ ...INPUT, charterOn: true })).toBe("one-way");
    expect(matchedByParts).toHaveBeenCalledWith(
      { question: holdAll, other: [""] },
      true,
    );
  });
});
