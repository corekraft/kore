import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRunner } from "./ledger-support.js";
import { json } from "./github-gh.js";
import { fromActions } from "./github-owner-actions.js";
import {
  OWNER,
  REPO,
  comment,
  listings,
  pr,
  prPages,
  stubGhHelpers,
} from "./github-owner-actions-support.js";

vi.mock("./github-gh.js");

beforeEach(stubGhHelpers);

describe("fromActions: a listing read only up to its page bound", () => {
  it("keeps the actions the capped listings read, and returns their warnings in order", async () => {
    listings({
      comments: [comment(OWNER)],
      commentsWarning: "comments reached back only to T1",
      events: [
        {
          id: 9,
          actor: { login: OWNER },
          created_at: "2026-01-03T00:00:00Z",
          issue: { number: 4 },
        },
      ],
      eventsWarning: "events reached back only to T2",
    });
    const got = await fromActions(fakeRunner(), REPO, OWNER);
    expect(got).toEqual({
      events: [
        {
          id: "github:owner.action:comment:5",
          source: "github",
          kind: "owner.action",
          occurredAt: "2026-01-02T03:00:00Z",
          number: 7,
        },
        {
          id: "github:owner.replied:comment:5",
          source: "github",
          kind: "owner.replied",
          occurredAt: "2026-01-02T03:00:00Z",
          number: 7,
        },
        {
          id: "github:owner.action:event:9",
          source: "github",
          kind: "owner.action",
          occurredAt: "2026-01-03T00:00:00Z",
          number: 4,
        },
      ],
      warnings: [
        "comments reached back only to T1",
        "events reached back only to T2",
      ],
    });
  });

  it("returns no warnings when both listings reached the window start", async () => {
    listings({ comments: [comment(OWNER)] });
    const got = await fromActions(fakeRunner(), REPO, OWNER);
    expect(typeof got !== "string" && got.warnings).toEqual([]);
  });
});

describe("fromActions: a pull request search read only up to GitHub's search cap", () => {
  const SINCE = "2026-11-01T00:00:00Z";
  /** Ten full pages of 100, newest updated first; the search counts 1200 in the window. */
  const tenPages = () =>
    Array.from({ length: 10 }, (_page, p) => ({
      nodes: Array.from({ length: 100 }, (_pr, i) => ({
        ...pr(p * 100 + i + 1, [OWNER]),
        updatedAt: `2026-11-${String(28 - p).padStart(2, "0")}T00:00:00Z`,
      })),
      issueCount: 1200,
      next: `c${p + 1}`,
    }));

  it("records the reviews it read, warns naming the bound and the stretch it did not reach, and fails nothing", async () => {
    listings({});
    prPages(...tenPages());
    const got = await fromActions(fakeRunner(), REPO, OWNER, SINCE);
    expect(vi.mocked(json)).toHaveBeenCalledTimes(10);
    expect(typeof got).not.toBe("string");
    if (typeof got === "string") {
      return;
    }
    expect(got.events).toHaveLength(1000);
    expect(got.warnings).toEqual([
      "gh pull request search reached back only to 2026-11-19T00:00:00Z after 1000 of the 1200 pull requests it counts, the most GitHub search returns (SEARCH_CAP in github-owner-actions.ts). What it read is recorded. Reviews on pull requests last updated from 2026-11-01T00:00:00Z to 2026-11-19T00:00:00Z stay unrecorded under this bound, by design. To record them, split the search by updated date in github-owner-actions.ts and poll once more with --since 2026-11-01T00:00:00Z.",
    ]);
  });

  it("warns the same way when the last page GitHub lists has no next page but the count is larger", async () => {
    listings({});
    const pages = tenPages();
    const last = { nodes: pages[9]?.nodes ?? [], issueCount: 1200 };
    prPages(...pages.slice(0, 9), last);
    const got = await fromActions(fakeRunner(), REPO, OWNER, SINCE);
    expect(typeof got !== "string" && got.warnings[0]).toMatch(
      /^gh pull request search reached back only to 2026-11-19T00:00:00Z after 1000 of the 1200/,
    );
  });

  it("names the stretch before the oldest it read when no window start is given", async () => {
    listings({});
    prPages(...tenPages());
    const got = await fromActions(fakeRunner(), REPO, OWNER);
    expect(typeof got !== "string" && got.warnings[0]).toContain(
      "Reviews on pull requests last updated before 2026-11-19T00:00:00Z stay unrecorded under this bound, by design. To record them, split the search by updated date in github-owner-actions.ts and poll once more with a --since that reaches back past them.",
    );
  });
});
