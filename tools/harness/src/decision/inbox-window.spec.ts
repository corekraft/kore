import { beforeEach, describe, expect, it, vi } from "vitest";
import { isTaggedComment } from "../ledger/index.js";
import { digestWindowStart, type IssueComment } from "./inbox-digest.js";

vi.mock("../ledger/index.js", () => ({
  isTaggedComment: vi.fn(),
  OWNER_ITEMS_ISSUE: 1923,
}));
vi.mock("./two-way-digest.js", () => ({
  twoWayDigestItems: vi.fn(),
  twoWayDigestFalls: vi.fn(),
}));
vi.mock("./two-way-digest-render.js", () => ({
  renderTwoWayDigest: vi.fn(),
}));

const OWNER = "corekraft-owner";
/** Seven days before this instant is 2026-11-23, the window's floor. */
const NOW = "2026-11-30T12:00:00.000Z";
const FLOOR = "2026-11-23";

function comment(login: string, body: string, at: string): IssueComment {
  return { login, body, at };
}

beforeEach(() => {
  vi.mocked(isTaggedComment).mockReset();
  vi.mocked(isTaggedComment).mockImplementation((body) =>
    body.startsWith("sender:"),
  );
});

describe("digestWindowStart starts the window at the owner's last untagged comment", () => {
  it("starts at the day of the owner's untagged comment when that is more than seven days back", () => {
    const comments = [
      comment(OWNER, "approve the ranking", "2026-11-10T09:00:00Z"),
    ];

    expect(digestWindowStart(comments, OWNER, NOW)).toBe("2026-11-10");
  });

  it("keeps the window at least seven days back when the owner's untagged comment is more recent", () => {
    const comments = [comment(OWNER, "option B", "2026-11-28T09:00:00Z")];

    expect(digestWindowStart(comments, OWNER, NOW)).toBe(FLOOR);
  });

  it("starts the window seven days back when a newer untagged comment replaces an older one that stretched it", () => {
    const comments = [
      comment(OWNER, "first reply", "2026-11-10T09:00:00Z"),
      comment(OWNER, "later reply", "2026-11-28T09:00:00Z"),
    ];

    expect(digestWindowStart(comments, OWNER, NOW)).toBe(FLOOR);
  });

  it("takes the owner's latest untagged comment, not the first one written", () => {
    const comments = [
      comment(OWNER, "first reply", "2026-11-05T08:00:00Z"),
      comment(OWNER, "later reply", "2026-11-12T08:00:00Z"),
    ];

    expect(digestWindowStart(comments, OWNER, NOW)).toBe("2026-11-12");
  });

  it("starts seven days back when the owner has written no untagged comment", () => {
    expect(digestWindowStart([], OWNER, NOW)).toBe(FLOOR);
  });

  it("skips the owner's tagged comments, which a session wrote and carry a sender line", () => {
    const comments = [
      comment(
        OWNER,
        "sender: the main session (gh issue comment)\nlane note",
        "2026-11-10T09:00:00Z",
      ),
    ];

    expect(digestWindowStart(comments, OWNER, NOW)).toBe(FLOOR);
  });

  it("skips an untagged comment by another login, which is not the owner's", () => {
    const comments = [
      comment("someone-else", "approve", "2026-11-10T09:00:00Z"),
    ];

    expect(digestWindowStart(comments, OWNER, NOW)).toBe(FLOOR);
  });

  it("matches the owner's login without regard to case", () => {
    const comments = [
      comment("Corekraft-Owner", "approve", "2026-11-10T09:00:00Z"),
    ];

    expect(digestWindowStart(comments, OWNER, NOW)).toBe("2026-11-10");
  });

  it("skips an empty comment, which is no reply", () => {
    const comments = [comment(OWNER, "   \n", "2026-11-10T09:00:00Z")];

    expect(digestWindowStart(comments, OWNER, NOW)).toBe(FLOOR);
  });

  it("asks the ledger's rule whether each comment is tagged, so no tag rule lives here", () => {
    const comments = [comment(OWNER, "approve", "2026-11-10T09:00:00Z")];

    digestWindowStart(comments, OWNER, NOW);

    expect(isTaggedComment).toHaveBeenCalledWith("approve");
  });
});
