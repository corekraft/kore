import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  digestWindowStart,
  windowDigest,
  type DigestInput,
} from "./inbox-digest.js";
import { digestOf, fakeDigest, REPO, OWNER, SINCE } from "./inbox-support.js";
import { renderTwoWayDigest } from "./two-way-digest-render.js";
import { twoWayDigestFalls, twoWayDigestItems } from "./two-way-digest.js";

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

const run = vi.fn<Runner["run"]>();
const runner: Runner = { run };

const FALL = {
  date: "2026-11-25",
  capability: "cap",
  product: "factory",
  rung: "r",
};

function digestInput(readDigest: DigestInput["readDigest"]): DigestInput {
  return { repo: REPO, owner: OWNER, readDigest };
}

beforeEach(() => {
  run.mockReset();
  vi.mocked(twoWayDigestItems).mockReset();
  vi.mocked(twoWayDigestItems).mockResolvedValue([]);
  vi.mocked(twoWayDigestFalls).mockReset();
  vi.mocked(twoWayDigestFalls).mockReturnValue([FALL]);
  vi.mocked(renderTwoWayDigest).mockReset();
  vi.mocked(renderTwoWayDigest).mockReturnValue(digestOf("DIGEST TEXT"));
});

describe("windowDigest renders the digest of the window from the digest's sources", () => {
  it("gathers the window's items and falls and renders them as the digest", async () => {
    const source = fakeDigest({
      reverted: new Set<number>([2362]),
      falls: [
        {
          capability: "cap",
          product: "factory",
          rung: "r",
          at: "2026-11-25T00:00:00Z",
        },
      ],
    });
    const readDigest = vi.fn(async () => source);

    const digest = await windowDigest(runner, digestInput(readDigest), SINCE);

    expect(readDigest).toHaveBeenCalledWith(SINCE);
    expect(twoWayDigestItems).toHaveBeenCalledWith({
      since: SINCE,
      owner: OWNER,
      defaults: source.defaults,
      pulls: source.pulls,
      reverted: source.reverted,
      runner,
      repo: REPO,
    });
    expect(twoWayDigestFalls).toHaveBeenCalledWith({
      since: SINCE,
      falls: source.falls,
    });
    expect(renderTwoWayDigest).toHaveBeenCalledWith({
      since: SINCE,
      items: [],
      falls: [FALL],
    });
    expect(digest).toEqual(digestOf("DIGEST TEXT"));
  });

  it("returns the digest source's refusal, and gathers and renders nothing", async () => {
    const readDigest = vi.fn(
      async () => "gh api could not read the status; rerun.",
    );

    const digest = await windowDigest(runner, digestInput(readDigest), SINCE);

    expect(digest).toBe("gh api could not read the status; rerun.");
    expect(twoWayDigestItems).not.toHaveBeenCalled();
    expect(renderTwoWayDigest).not.toHaveBeenCalled();
  });

  it("returns the digest items' refusal, and renders nothing", async () => {
    vi.mocked(twoWayDigestItems).mockResolvedValue(
      "the status read on the head failed; rerun.",
    );
    const readDigest = vi.fn(async () => fakeDigest());

    const digest = await windowDigest(runner, digestInput(readDigest), SINCE);

    expect(digest).toBe("the status read on the head failed; rerun.");
    expect(renderTwoWayDigest).not.toHaveBeenCalled();
  });
});

describe("digestWindowStart never throws on an owner comment with no time", () => {
  const NOW = "2026-11-30T12:00:00Z";

  it("starts the window seven days back when the owner's only comment has no createdAt, and does not throw", () => {
    const comments = [{ login: OWNER, body: "a note", at: "" }];

    expect(() => digestWindowStart(comments, OWNER, NOW)).not.toThrow();
    expect(digestWindowStart(comments, OWNER, NOW)).toBe("2026-11-23");
  });

  it("still starts at the owner's latest timed untagged comment when another owner comment has no createdAt", () => {
    const comments = [
      { login: OWNER, body: "no time", at: "" },
      { login: OWNER, body: "a note", at: "2026-11-10T09:00:00Z" },
    ];

    expect(digestWindowStart(comments, OWNER, NOW)).toBe("2026-11-10");
  });
});
