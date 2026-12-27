import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseBrief, type BriefResult } from "./brief.js";
import { matchedParts } from "./matched-text.js";
import { matchedByParts } from "./matcher.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";
import { decisionRoute, type GatedRoute } from "./two-way-route.js";
import { twoWayOf } from "./answer-route.js";

const MATCHED_PARTS = { question: "", other: ["the matched text"] };

vi.mock("./brief.js", () => ({
  parseBrief: vi.fn(),
}));
vi.mock("./matched-text.js", () => ({ matchedParts: vi.fn() }));
vi.mock("./matcher.js", () => ({
  matchedByParts: vi.fn(),
}));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./reserved.js", () => ({
  RESERVED_CATEGORIES: [
    { category: "product-scope" },
    { category: "architecture" },
  ],
}));
vi.mock("./two-way-route.js", () => ({
  decisionRoute: vi.fn(),
}));

const ISSUE = 2300;
const BODY = "the decision brief body";
const READABLE = {
  brief: { question: "Which store holds the backups?", recommendation: "A" },
} as unknown as BriefResult;
const TWO_WAY: GatedRoute = {
  route: "two-way",
  audited: "two-way",
  reasons: [],
};
const ONE_WAY: GatedRoute = {
  route: "one-way",
  audited: "one-way",
  reasons: ["a challenger says one-way"],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseBrief).mockReturnValue(READABLE);
  vi.mocked(matchedParts).mockReturnValue(MATCHED_PARTS);
  vi.mocked(matchedByParts).mockReturnValue("product-scope");
  vi.mocked(briefDigest).mockReturnValue("digest-now");
  vi.mocked(parseWriterMarker).mockReturnValue({
    role: "writer",
    session: "writer-session",
    model: "claude-haiku-5-5",
  });
  vi.mocked(parseVerdict).mockImplementation((body) => {
    if (body.startsWith("verdict on now")) {
      return { verdict: { digest: "digest-now" } } as never;
    }
    if (body.startsWith("verdict on before")) {
      return { verdict: { digest: "digest-before" } } as never;
    }
    return undefined;
  });
  vi.mocked(decisionRoute).mockReturnValue(TWO_WAY);
});

describe("twoWayOf reads a brief's two-way route through decisionRoute", () => {
  it("an unreadable brief is never two-way and never reaches the route", () => {
    vi.mocked(parseBrief).mockReturnValue({
      missing: [{ field: "tests", reason: "not ticked" }],
    });

    expect(twoWayOf({ issue: ISSUE, body: BODY, comments: [] }, true)).toBe(
      false,
    );
    expect(decisionRoute).not.toHaveBeenCalled();
  });

  it("a brief whose route is two-way with the flag on is two-way", () => {
    expect(twoWayOf({ issue: ISSUE, body: BODY, comments: [] }, true)).toBe(
      true,
    );
  });

  it("hands decisionRoute the brief, its matched category, the reserved list, the verdicts on the current digest and the writer", () => {
    const comments = [
      "verdict on now: two-way",
      "verdict on before: one-way",
      "an ordinary comment",
    ];

    twoWayOf({ issue: ISSUE, body: BODY, comments }, true);

    expect(matchedByParts).toHaveBeenCalledWith(MATCHED_PARTS, false);
    expect(decisionRoute).toHaveBeenCalledWith(
      {
        brief: READABLE,
        matched: "product-scope",
        reserved: ["product-scope", "architecture"],
        verdicts: ["verdict on now: two-way"],
        issue: ISSUE,
        author: "writer-session",
      },
      true,
    );
  });

  it("a route that is one-way is not two-way", () => {
    vi.mocked(decisionRoute).mockReturnValue(ONE_WAY);

    expect(twoWayOf({ issue: ISSUE, body: BODY, comments: [] }, true)).toBe(
      false,
    );
  });

  it("passes the flag through, so a two-way door with the flag off is not two-way", () => {
    vi.mocked(decisionRoute).mockReturnValue(ONE_WAY);

    twoWayOf({ issue: ISSUE, body: BODY, comments: [] }, false);

    expect(decisionRoute).toHaveBeenCalledWith(expect.anything(), false);
  });
});

describe("twoWayOf with a question field that the charter matcher reads as hold all", () => {
  it("is not two-way, with the question in the question field of the match", () => {
    const holdAll = "May we act while hold all stands";
    vi.mocked(parseBrief).mockReturnValue({
      brief: { question: holdAll, recommendation: "A" },
    } as unknown as BriefResult);
    vi.mocked(matchedParts).mockImplementation((_body, brief) => ({
      question: brief.question,
      other: [""],
    }));
    vi.mocked(matchedByParts).mockImplementation(({ question }) =>
      question === holdAll ? "charter" : undefined,
    );
    vi.mocked(decisionRoute).mockImplementation((input) =>
      input.matched === "charter" ? ONE_WAY : TWO_WAY,
    );

    expect(
      twoWayOf({ issue: ISSUE, body: BODY, comments: [] }, true, true),
    ).toBe(false);
    expect(matchedByParts).toHaveBeenCalledWith(
      { question: holdAll, other: [""] },
      true,
    );
  });
});

describe("twoWayOf with a round carried from a superseded brief", () => {
  it("routes on the carried verdicts and names the brief they were given on", () => {
    const carried = { from: 9, verdicts: ["carried verdict"] };

    twoWayOf({ issue: ISSUE, body: BODY, comments: [], carried }, true);

    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        verdicts: ["carried verdict"],
        carriedFrom: 9,
        issue: ISSUE,
      }),
      true,
    );
  });
});
