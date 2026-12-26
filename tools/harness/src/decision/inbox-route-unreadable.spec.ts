import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefResult } from "./brief.js";
import { parseBrief } from "./brief.js";
import { briefFixture } from "./brief-support.js";
import {
  inboxItemOf,
  type CommentRef,
  type OpenDecision,
} from "./inbox-route.js";
import { matchedParts } from "./matched-text.js";
import { matchedByParts } from "./matcher.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";
import { decisionRoute } from "./two-way-route.js";

const MATCHED_PARTS = { question: "", other: ["the matched text"] };

vi.mock("./brief.js", () => ({ parseBrief: vi.fn() }));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./matched-text.js", () => ({ matchedParts: vi.fn() }));
vi.mock("./matcher.js", () => ({ matchedByParts: vi.fn() }));
vi.mock("./inbox-route-gates.js", () => ({
  gatesOf: vi.fn(() => []),
  heldByOwner: vi.fn(() => false),
}));
vi.mock("./two-way-route.js", () => ({ decisionRoute: vi.fn() }));

const ISSUE = 3359;
const UNREADABLE = '<!-- decision-verdict {"brief":3359,"door":"maybe"} -->';
const PROSE = "A human reply that says nothing about the brief.";

function comment(body: string, at: string): CommentRef {
  return { body, at, url: `https://example.test/issues/${ISSUE}#${at}` };
}

function decision(comments: readonly CommentRef[]): OpenDecision {
  return {
    issue: ISSUE,
    title: "Decision: which store holds the backups?",
    opened: "2026-12-05",
    labels: ["shape:decision"],
    body: "the brief body",
    comments,
    unblocks: 3,
  };
}

beforeEach(() => {
  vi.mocked(parseBrief).mockReturnValue({
    brief: briefFixture({ question: "Which store holds the backups?" }),
  } as BriefResult);
  vi.mocked(parseWriterMarker).mockReturnValue({
    role: "decide",
    session: "decide-3359",
    model: "claude-haiku-5-5",
  });
  vi.mocked(briefDigest).mockReturnValue("c".repeat(64));
  vi.mocked(parseVerdict).mockReturnValue(undefined);
  vi.mocked(matchedParts).mockReturnValue(MATCHED_PARTS);
  vi.mocked(matchedByParts).mockReturnValue(undefined);
  vi.mocked(decisionRoute).mockReturnValue({
    route: "one-way",
    audited: "one-way",
    reasons: [],
  });
});

describe("inboxItemOf passes a challenger verdict comment that cannot be read to the router", () => {
  it("hands the unreadable body and the flag to the router when the unreadable verdict flag is on", () => {
    inboxItemOf(
      decision([comment(UNREADABLE, "2026-12-05T10:00:00Z")]),
      true,
      true,
      true,
    );

    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        comments: [UNREADABLE],
        charterOn: true,
        unreadableOn: true,
      }),
      true,
    );
  });

  it("hands the router the same input as main when the unreadable verdict flag is off", () => {
    inboxItemOf(
      decision([comment(UNREADABLE, "2026-12-05T10:00:00Z")]),
      true,
      true,
    );

    const passed = vi.mocked(decisionRoute).mock.calls[0]?.[0];
    expect(passed).not.toHaveProperty("comments");
    expect(passed).not.toHaveProperty("unreadableOn");
  });

  it("hands every comment body to the router, leaving the verdict marker check to it", () => {
    inboxItemOf(
      decision([comment(PROSE, "2026-12-05T10:00:00Z")]),
      true,
      true,
      true,
    );

    expect(vi.mocked(decisionRoute).mock.calls[0]?.[0].comments).toEqual([
      PROSE,
    ]);
  });

  it("keeps an unreadable body with the verdicts of a carried round", () => {
    const carried = { from: 3300, verdicts: ["a readable round verdict"] };
    inboxItemOf(
      { ...decision([comment(UNREADABLE, "2026-12-05T10:00:00Z")]), carried },
      true,
      true,
      true,
    );

    const passed = vi.mocked(decisionRoute).mock.calls[0]?.[0];
    expect(passed?.verdicts).toEqual(["a readable round verdict"]);
    expect(passed?.comments).toEqual([UNREADABLE]);
  });

  it("hands the unreadable verdicts of the briefs it supersedes to the router as carried doubt", () => {
    const carried = { from: 3300, verdicts: [], unreadable: [UNREADABLE] };
    inboxItemOf({ ...decision([]), carried }, true, true, true);

    const passed = vi.mocked(decisionRoute).mock.calls[0]?.[0];
    expect(passed?.carriedUnreadable).toEqual([UNREADABLE]);
  });

  it("hands no carried doubt to the router when the unreadable verdict flag is off", () => {
    const carried = { from: 3300, verdicts: [], unreadable: [UNREADABLE] };
    inboxItemOf({ ...decision([]), carried }, true, true);

    const passed = vi.mocked(decisionRoute).mock.calls[0]?.[0];
    expect(passed).not.toHaveProperty("carriedUnreadable");
  });
});
