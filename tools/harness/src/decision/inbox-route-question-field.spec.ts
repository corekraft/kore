import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult } from "./brief.js";
import { parseBrief } from "./brief.js";
import { inboxItemOf, type OpenDecision } from "./inbox-route.js";
import { matchedParts } from "./matched-text.js";
import { matchedByParts } from "./matcher.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";
import { decisionRoute } from "./two-way-route.js";

const HOLD_ALL = "May we act while hold all stands";
const ISSUE = 2300;
const CURRENT = "c".repeat(64);

vi.mock("./brief.js", () => ({ parseBrief: vi.fn() }));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./matched-text.js", () => ({ matchedParts: vi.fn() }));
vi.mock("./matcher.js", () => ({ matchedByParts: vi.fn() }));
vi.mock("./reserved.js", () => ({
  RESERVED_CATEGORIES: [{ category: "destruction" }],
}));
vi.mock("./inbox-route-gates.js", () => ({
  gatesOf: vi.fn(() => []),
  heldByOwner: vi.fn(() => false),
}));
vi.mock("./two-way-route.js", () => ({ decisionRoute: vi.fn() }));

function brief(question: string): BriefResult {
  return {
    brief: {
      question,
      category: "product-scope",
      options: ["A", "B"],
      evidence: ["#2222"],
      recommendation: "A",
      tests: {
        flagOrNoChange: true,
        revertable: true,
        noExternalEffect: true,
        destroysNothing: true,
      },
      reversibility: "none tried, the store is one file",
      unblocks: [2301],
      default: { kind: "dated", option: "A", date: "2026-12-14" },
    },
  };
}

function decision(): OpenDecision {
  return {
    issue: ISSUE,
    title: "Decision: which store holds the backups?",
    opened: "2026-11-20",
    labels: ["shape:decision"],
    body: "the brief body",
    comments: [],
    unblocks: 3,
  };
}

function routed(route: "one-way" | "two-way" | "advisor") {
  return { route, audited: route, reasons: [`the route is ${route}`] };
}

beforeEach(() => {
  vi.mocked(briefDigest).mockReturnValue(CURRENT);
  vi.mocked(parseWriterMarker).mockReturnValue({
    role: "decide",
    session: "decide-2300",
    model: "claude-haiku-5-5",
  });
  vi.mocked(parseVerdict).mockReturnValue(undefined);
});

describe("inboxItemOf with a question field that the charter matcher reads as hold all", () => {
  it("shows the brief to the owner one-way, with the question in the question field of the match", () => {
    vi.mocked(parseBrief).mockReturnValue(brief(HOLD_ALL));
    vi.mocked(matchedParts).mockImplementation((_body, parsed) => ({
      question: parsed.question,
      other: [""],
    }));
    vi.mocked(matchedByParts).mockImplementation(({ question }) =>
      question === HOLD_ALL ? "charter" : undefined,
    );
    vi.mocked(decisionRoute).mockImplementation((input) =>
      routed(input.matched === "charter" ? "one-way" : "advisor"),
    );

    expect(inboxItemOf(decision(), true, true)?.route).toBe("one-way");
    expect(matchedByParts).toHaveBeenCalledWith(
      { question: HOLD_ALL, other: [""] },
      true,
    );
  });
});
