import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRunner } from "./ledger-support.js";
import { fromActions } from "./github-owner-actions.js";
import {
  OWNER,
  REPO,
  comment,
  listings,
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
