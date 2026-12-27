import { beforeEach, describe, expect, it, vi } from "vitest";
import { ONE_WAY_WAIT_LABEL, PAUSED_DECISION_LABEL } from "./answer-labels.js";
import type { BriefResult, DecisionBrief, MissingField } from "./brief.js";
import { parseBrief } from "./brief.js";
import { heldByOwner } from "./inbox-route-gates.js";
import { inboxItemOf, type OpenDecision } from "./inbox-route.js";
import { matchedParts } from "./matched-text.js";
import { matchedByParts } from "./matcher.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { decisionRoute } from "./two-way-route.js";

const PARTS = { question: "", other: ["the matched text"] };

vi.mock("./brief.js", () => ({ parseBrief: vi.fn() }));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./matched-text.js", () => ({ matchedParts: vi.fn() }));
vi.mock("./matcher.js", () => ({ matchedByParts: vi.fn() }));
vi.mock("./reserved.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./reserved.js")>()),
  reservedCategory: vi.fn(),
}));
vi.mock("./inbox-route-gates.js", () => ({
  gatesOf: vi.fn(() => []),
  heldByOwner: vi.fn(() => false),
}));
vi.mock("./two-way-route.js", () => ({
  decisionRoute: vi.fn(),
}));

const ISSUE = 2300;
const TITLE = "Decision: which store holds the backups?";
const OPENED = "2026-11-20";
const BODY = "the brief body";
const CURRENT = "c".repeat(64);
const STALE = "d".repeat(64);
const SESSION = "decide-2300";
const NONE = { kind: "none" };

function brief(overrides: Partial<DecisionBrief> = {}): BriefResult {
  return {
    brief: {
      question: "Which store holds the backups?",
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
      ...overrides,
    },
  };
}

function decision(overrides: Partial<OpenDecision> = {}): OpenDecision {
  return {
    issue: ISSUE,
    title: TITLE,
    opened: OPENED,
    labels: ["shape:decision"],
    body: BODY,
    comments: [],
    unblocks: 3,
    ...overrides,
  };
}

function verdictOn(digest: string) {
  return {
    writer: { role: "challenger", session: "c1", model: "claude-haiku-5-5" },
    verdict: {
      brief: ISSUE,
      counterArgument: "a counter-argument",
      escalates: false,
      outsideProduct: false,
      digest,
      door: "one-way" as const,
    },
  };
}

function routed(route: "one-way" | "two-way" | "advisor") {
  return { route, audited: route, reasons: [`the route is ${route}`] };
}

beforeEach(() => {
  vi.mocked(parseBrief).mockReset();
  vi.mocked(matchedByParts).mockReset();
  vi.mocked(parseWriterMarker).mockReset();
  vi.mocked(parseVerdict).mockReset();
  vi.mocked(briefDigest).mockReset();
  vi.mocked(decisionRoute).mockReset();
  vi.mocked(briefDigest).mockReturnValue(CURRENT);
  vi.mocked(parseWriterMarker).mockReturnValue({
    role: "decide",
    session: SESSION,
    model: "claude-haiku-5-5",
  });
  vi.mocked(parseVerdict).mockReturnValue(undefined);
  vi.mocked(matchedParts).mockReturnValue(PARTS);
  vi.mocked(matchedByParts).mockReturnValue(undefined);
  vi.mocked(parseBrief).mockReturnValue(brief());
  vi.mocked(decisionRoute).mockReturnValue(routed("one-way"));
});

describe("inboxItemOf shows an unreadable brief as incomplete, never dropped", () => {
  it("lists the incomplete brief with each missing field and its fix, and asks no route", () => {
    const missing: MissingField[] = [
      {
        field: "category",
        reason: "write one declared category, such as product-scope",
      },
    ];
    vi.mocked(parseBrief).mockReturnValue({ missing });

    expect(inboxItemOf(decision(), false)).toEqual({
      route: "incomplete",
      issue: ISSUE,
      title: TITLE,
      opened: OPENED,
      missing,
    });
    expect(decisionRoute).not.toHaveBeenCalled();
  });
});

describe("inboxItemOf lists a routed decision with what the owner needs", () => {
  it("lists a one-way decision with the count of issues it unblocks", () => {
    vi.mocked(decisionRoute).mockReturnValue(routed("one-way"));

    expect(inboxItemOf(decision({ unblocks: 3 }), true)).toEqual({
      route: "one-way",
      issue: ISSUE,
      title: TITLE,
      opened: OPENED,
      unblocks: 3,
      counter: NONE,
    });
  });

  it("lists a two-way decision with the date its dated default takes effect", () => {
    vi.mocked(decisionRoute).mockReturnValue(routed("two-way"));

    expect(inboxItemOf(decision(), true)).toEqual({
      route: "two-way",
      issue: ISSUE,
      title: TITLE,
      opened: OPENED,
      defaultDate: "2026-12-14",
      counter: NONE,
    });
  });

  it("lists a two-way route with no dated default as one-way, never with a default date it lacks", () => {
    vi.mocked(decisionRoute).mockReturnValue(routed("two-way"));
    vi.mocked(parseBrief).mockReturnValue(brief({ default: { kind: "none" } }));

    expect(inboxItemOf(decision({ unblocks: 2 }), true)).toEqual({
      route: "one-way",
      issue: ISSUE,
      title: TITLE,
      opened: OPENED,
      unblocks: 2,
      counter: NONE,
    });
  });

  it("gives no item to a question the advisor decides, since it is not the owner's", () => {
    vi.mocked(decisionRoute).mockReturnValue(routed("advisor"));

    const item = inboxItemOf(decision(), true);

    expect(decisionRoute).toHaveBeenCalledTimes(1);
    expect(item).toBeUndefined();
  });
});

describe("inboxItemOf shows a held or paused decision as waiting on the owner", () => {
  beforeEach(() => vi.mocked(heldByOwner).mockReturnValue(true));
  it("lists a decision labelled decision:one-way-wait as one-way, even when its route is two-way", () => {
    vi.mocked(decisionRoute).mockReturnValue(routed("two-way"));

    expect(
      inboxItemOf(
        decision({
          labels: ["shape:decision", ONE_WAY_WAIT_LABEL],
          unblocks: 4,
        }),
        true,
      ),
    ).toEqual({
      route: "one-way",
      issue: ISSUE,
      title: TITLE,
      opened: OPENED,
      unblocks: 4,
      counter: NONE,
    });
  });

  it("lists a decision labelled paused as one-way with no default date, since its default is not taken", () => {
    vi.mocked(decisionRoute).mockReturnValue(routed("two-way"));

    expect(
      inboxItemOf(
        decision({
          labels: ["shape:decision", "paused"],
          unblocks: 2,
        }),
        true,
      ),
    ).toEqual({
      route: "one-way",
      issue: ISSUE,
      title: TITLE,
      opened: OPENED,
      unblocks: 2,
      counter: NONE,
    });
  });

  it("lists a decision labelled decision:paused as one-way, since its default waits for the owner's reply", () => {
    vi.mocked(decisionRoute).mockReturnValue(routed("two-way"));

    expect(
      inboxItemOf(
        decision({
          labels: ["shape:decision", PAUSED_DECISION_LABEL],
          unblocks: 1,
        }),
        true,
      ),
    ).toEqual({
      route: "one-way",
      issue: ISSUE,
      title: TITLE,
      opened: OPENED,
      unblocks: 1,
      counter: NONE,
    });
  });
});

describe("inboxItemOf routes on what the default rule would count", () => {
  it("passes the route only the verdicts that carry the brief's current digest", () => {
    vi.mocked(parseVerdict).mockImplementation((body) => {
      if (body === "verdict-current") {
        return verdictOn(CURRENT);
      }
      if (body === "verdict-stale") {
        return verdictOn(STALE);
      }
      return undefined;
    });

    inboxItemOf(
      decision({
        comments: [
          { body: "verdict-current", at: "", url: "" },
          { body: "verdict-stale", at: "", url: "" },
          { body: "a plain comment", at: "", url: "" },
        ],
      }),
      true,
    );

    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({ verdicts: ["verdict-current"] }),
      true,
    );
  });

  it("passes the brief's writer session as the author, or none when the brief carries no writer marker", () => {
    inboxItemOf(decision(), true);
    expect(decisionRoute).toHaveBeenLastCalledWith(
      expect.objectContaining({ author: SESSION }),
      true,
    );

    vi.mocked(parseWriterMarker).mockReturnValue(undefined);
    inboxItemOf(decision(), true);
    expect(decisionRoute).toHaveBeenLastCalledWith(
      expect.objectContaining({ author: "" }),
      true,
    );
  });

  it("matches the question and recommendation, and passes the reserved category names in force", () => {
    vi.mocked(matchedByParts).mockReturnValue("destruction");

    inboxItemOf(decision(), false);

    expect(matchedByParts).toHaveBeenCalledWith(PARTS, false);
    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        matched: "destruction",
        reserved: RESERVED_CATEGORIES.map((entry) => entry.category),
        issue: ISSUE,
      }),
      false,
    );
  });

  it("passes the two-way flag through to the router as the caller set it", () => {
    inboxItemOf(decision(), false);

    expect(decisionRoute).toHaveBeenCalledWith(expect.anything(), false);
  });
});

describe("inboxItemOf with a round carried from a superseded brief", () => {
  it("routes on the carried verdicts and names the brief they were given on", () => {
    const carried = { from: 9, verdicts: ["carried verdict"] };

    inboxItemOf(decision({ carried }), true);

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
