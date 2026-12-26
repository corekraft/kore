import { beforeEach, describe, expect, it, vi } from "vitest";
import { twoWayOf } from "./answer-route.js";
import { parseBrief } from "./brief.js";
import { briefFixture } from "./brief-support.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";
import { decisionRoute } from "./two-way-route.js";

vi.mock("./brief.js", () => ({ parseBrief: vi.fn() }));
vi.mock("./matched-text.js", () => ({ matchedParts: vi.fn(() => "text") }));
vi.mock("./matcher.js", () => ({ matchedByParts: vi.fn(() => undefined) }));
vi.mock("./markers.js", () => ({
  briefDigest: vi.fn(),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
}));
vi.mock("./reserved.js", () => ({ RESERVED_CATEGORIES: [] }));
vi.mock("./two-way-route.js", () => ({ decisionRoute: vi.fn() }));

const UNREADABLE = '<!-- decision-verdict {"brief":3359,"door":"maybe"} -->';
const PROSE = "A reply that names no verdict.";

beforeEach(() => {
  vi.mocked(parseBrief).mockReturnValue({
    brief: briefFixture({ question: "Which store holds the backups?" }),
  });
  vi.mocked(briefDigest).mockReturnValue("c".repeat(64));
  vi.mocked(parseVerdict).mockReturnValue(undefined);
  vi.mocked(parseWriterMarker).mockReturnValue({
    role: "decide",
    session: "decide-3359",
    model: "claude-haiku-5-5",
  });
  vi.mocked(decisionRoute).mockReturnValue({
    route: "one-way",
    audited: "one-way",
    reasons: [],
  });
});

describe("twoWayOf passes a challenger verdict comment that cannot be read to the router", () => {
  it("hands the unreadable body and the flag to the router when the unreadable verdict flag is on", () => {
    twoWayOf(
      { issue: 3359, body: "a brief", comments: [UNREADABLE, PROSE] },
      true,
      true,
      true,
    );

    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        comments: [UNREADABLE, PROSE],
        charterOn: true,
        unreadableOn: true,
      }),
      true,
    );
  });

  it("hands the router the same input as main when the unreadable verdict flag is off", () => {
    twoWayOf(
      { issue: 3359, body: "a brief", comments: [UNREADABLE] },
      true,
      true,
    );

    const passed = vi.mocked(decisionRoute).mock.calls[0]?.[0];
    expect(passed).not.toHaveProperty("comments");
    expect(passed).not.toHaveProperty("unreadableOn");
  });

  it("hands the unreadable verdicts of the briefs it supersedes to the router as carried doubt", () => {
    twoWayOf(
      {
        issue: 3359,
        body: "a brief",
        comments: [PROSE],
        carried: { from: 3300, verdicts: [], unreadable: [UNREADABLE] },
      },
      true,
      true,
      true,
    );

    expect(decisionRoute).toHaveBeenCalledWith(
      expect.objectContaining({ carriedUnreadable: [UNREADABLE] }),
      true,
    );
  });

  it("answers two-way when the router routes the brief two-way", () => {
    vi.mocked(decisionRoute).mockReturnValue({
      route: "two-way",
      audited: "two-way",
      reasons: [],
    });

    expect(
      twoWayOf(
        { issue: 3359, body: "a brief", comments: [UNREADABLE] },
        true,
        true,
        true,
      ),
    ).toBe(true);
  });
});
