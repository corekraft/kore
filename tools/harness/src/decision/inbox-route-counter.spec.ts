import { beforeEach, describe, expect, it, vi } from "vitest";
import { ONE_WAY_WAIT_LABEL } from "./answer-labels.js";
import type { BriefResult, DecisionBrief } from "./brief.js";
import { parseBrief } from "./brief.js";
import { heldByOwner } from "./inbox-route-gates.js";
import { inboxItemOf, type OpenDecision } from "./inbox-route.js";
import { matchedByParts } from "./matcher.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("./brief.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./brief.js")>()),
  parseBrief: vi.fn(),
}));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./matcher.js", () => ({
  matchedByParts: vi.fn(),
}));
vi.mock("./inbox-route-gates.js", () => ({
  gatesOf: vi.fn(() => []),
  heldByOwner: vi.fn(() => false),
}));
vi.mock("./two-way-route.js", () => ({
  decisionRoute: vi.fn(),
}));

const ISSUE = 2300;
const CURRENT = "c".repeat(64);
const STALE = "d".repeat(64);
const EARLY = "2026-11-25T10:00:00Z";
const LATE = "2026-11-26T10:00:00Z";
const LINK = "https://github.com/corekraft/kore/issues/2300#issuecomment-";

function brief(): BriefResult {
  const parsed: DecisionBrief = {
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
  };
  return { brief: parsed };
}

function decision(overrides: Partial<OpenDecision> = {}): OpenDecision {
  return {
    issue: ISSUE,
    title: "Decision: which store holds the backups?",
    opened: "2026-11-20",
    labels: ["shape:decision"],
    body: "the brief body",
    comments: [],
    unblocks: 3,
    ...overrides,
  };
}

function verdictOf(
  digest: string,
  counterArgument: string,
  outsideProduct = false,
) {
  return {
    writer: { role: "challenger", session: "c1", model: "claude-haiku-5-5" },
    verdict: {
      brief: ISSUE,
      counterArgument,
      escalates: false,
      outsideProduct,
      digest,
      door: "one-way" as const,
    },
  };
}

beforeEach(() => {
  vi.mocked(parseBrief).mockReset();
  vi.mocked(matchedByParts).mockReset();
  vi.mocked(parseWriterMarker).mockReset();
  vi.mocked(parseVerdict).mockReset();
  vi.mocked(briefDigest).mockReset();
  vi.mocked(decisionRoute).mockReset();
  vi.mocked(briefDigest).mockReturnValue(CURRENT);
  vi.mocked(parseWriterMarker).mockReturnValue(undefined);
  vi.mocked(parseVerdict).mockReturnValue(undefined);
  vi.mocked(matchedByParts).mockReturnValue(undefined);
  vi.mocked(parseBrief).mockReturnValue(brief());
  vi.mocked(decisionRoute).mockReturnValue({
    route: "one-way",
    audited: "one-way",
    reasons: [],
  });
});

describe("inboxItemOf names no counter-argument when no verdict is on the brief's digest", () => {
  it("gives a row with no verdict the none counter", () => {
    expect(inboxItemOf(decision(), true)).toMatchObject({
      counter: { kind: "none" },
    });
  });

  it("ignores a verdict given against an older digest, so it names no counter", () => {
    vi.mocked(parseVerdict).mockImplementation((body) =>
      body === "stale" ? verdictOf(STALE, "an old counter") : undefined,
    );

    expect(
      inboxItemOf(
        decision({ comments: [{ body: "stale", at: LATE, url: LINK + "1" }] }),
        true,
      ),
    ).toMatchObject({ counter: { kind: "none" } });
  });
});

describe("inboxItemOf shows the newest verdict on the brief's current digest", () => {
  it("shows the one verdict on the current digest, with its counter-argument, kind and comment link", () => {
    vi.mocked(parseVerdict).mockImplementation((body) =>
      body === "only" ? verdictOf(CURRENT, "Keep one file.", true) : undefined,
    );

    expect(
      inboxItemOf(
        decision({ comments: [{ body: "only", at: EARLY, url: LINK + "7" }] }),
        true,
      ),
    ).toMatchObject({
      counter: {
        kind: "verdict",
        counterArgument: "Keep one file.",
        outsideProduct: true,
        url: LINK + "7",
      },
    });
  });

  it("picks the newest by creation time when two verdicts share the digest, not the earlier one listed last", () => {
    vi.mocked(parseVerdict).mockImplementation((body) => {
      if (body === "newer") {
        return verdictOf(CURRENT, "The late counter.");
      }
      if (body === "older") {
        return verdictOf(CURRENT, "The early counter.");
      }
      return undefined;
    });

    expect(
      inboxItemOf(
        decision({
          comments: [
            { body: "newer", at: LATE, url: LINK + "9" },
            { body: "older", at: EARLY, url: LINK + "8" },
          ],
        }),
        true,
      ),
    ).toMatchObject({
      counter: { counterArgument: "The late counter.", url: LINK + "9" },
    });
  });

  it("ignores a newer verdict on a stale digest and shows the newest current one", () => {
    vi.mocked(parseVerdict).mockImplementation((body) => {
      if (body === "current") {
        return verdictOf(CURRENT, "The current counter.");
      }
      if (body === "stale") {
        return verdictOf(STALE, "The stale counter.");
      }
      return undefined;
    });

    expect(
      inboxItemOf(
        decision({
          comments: [
            { body: "current", at: EARLY, url: LINK + "3" },
            { body: "stale", at: LATE, url: LINK + "4" },
          ],
        }),
        true,
      ),
    ).toMatchObject({
      counter: { counterArgument: "The current counter.", url: LINK + "3" },
    });
  });
});

describe("inboxItemOf gives a two-way or held row the counter too", () => {
  it("gives a two-way row with a current verdict the verdict as its counter", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "two-way",
      audited: "two-way",
      reasons: [],
    });
    vi.mocked(parseVerdict).mockImplementation((body) =>
      body === "v" ? verdictOf(CURRENT, "Two-way counter.") : undefined,
    );

    expect(
      inboxItemOf(
        decision({ comments: [{ body: "v", at: EARLY, url: LINK + "2" }] }),
        true,
      ),
    ).toMatchObject({
      route: "two-way",
      counter: { kind: "verdict", counterArgument: "Two-way counter." },
    });
  });

  it("gives a held row with a current verdict the verdict as its counter, and shows it one-way", () => {
    vi.mocked(heldByOwner).mockReturnValue(true);
    vi.mocked(decisionRoute).mockReturnValue({
      route: "two-way",
      audited: "two-way",
      reasons: [],
    });
    vi.mocked(parseVerdict).mockImplementation((body) =>
      body === "v" ? verdictOf(CURRENT, "Held counter.") : undefined,
    );

    expect(
      inboxItemOf(
        decision({
          labels: ["shape:decision", ONE_WAY_WAIT_LABEL],
          comments: [{ body: "v", at: EARLY, url: LINK + "5" }],
        }),
        true,
      ),
    ).toMatchObject({
      route: "one-way",
      counter: { kind: "verdict", counterArgument: "Held counter." },
    });
  });
});
