import { describe, expect, it, vi } from "vitest";
import { PAGE } from "./github-gh.js";
import { APPROVED_MARKER, fromActions } from "./github-owner-actions.js";
import type { CommentFilter } from "./github-owner-actions.js";
import { KEEP_ALL } from "./github-owner-actions-support.js";
import { FakeRunner } from "../testing/index.js";

const REPO = "corekraft/kore";
const OWNER = "junners";
const COMMENTS = `repos/${REPO}/issues/comments?sort=created&direction=desc&per_page=${PAGE}&page=1`;
const EVENTS = `repos/${REPO}/issues/events?per_page=${PAGE}&page=1`;
const EMPTY_SEARCH = `{"data":{"search":{"issueCount":0,"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[]}}}`;

const comment = (login: string, body = "a note") => ({
  id: 1,
  body,
  created_at: "2026-01-02T03:00:00Z",
  issue_url: "https://api.github.com/repos/corekraft/kore/issues/7",
  user: { login, type: "User" },
});

const labelEvent = {
  id: 9,
  event: "labeled",
  label: { name: "ready-for-agent" },
  issue: { number: 7 },
  actor: { login: OWNER },
  created_at: "2026-01-03T00:00:00Z",
};

const onlyOwner: CommentFilter = (comments) =>
  comments.filter((c) => (c["user"] as { login: string }).login === OWNER);

function runnerWith(comments: unknown[]): FakeRunner {
  return new FakeRunner([
    {
      match: (_command, args) => args[1] === COMMENTS,
      result: { stdout: JSON.stringify(comments) },
    },
    {
      match: (_command, args) => args[1] === EVENTS,
      result: { stdout: JSON.stringify([labelEvent]) },
    },
    {
      match: (_command, args) => args.includes("graphql"),
      result: { stdout: EMPTY_SEARCH },
    },
  ]);
}

describe("fromActions: only the comments that the filter keeps count", () => {
  it("keeps the owner's label event when the filter drops an approval marker from an outside account", async () => {
    const runner = runnerWith([
      comment("someone", `${APPROVED_MARKER}\nwritten by someone`),
    ]);

    expect(await fromActions(runner, REPO, OWNER, onlyOwner)).toEqual({
      events: [
        {
          id: "github:owner.action:event:9",
          source: "github",
          kind: "owner.action",
          occurredAt: "2026-01-03T00:00:00Z",
          number: 7,
        },
      ],
      warnings: [],
    });
  });

  it("drops the owner's label event when the filter keeps the approval marker, as before", async () => {
    const runner = runnerWith([comment("kore-writer[bot]", APPROVED_MARKER)]);

    expect(await fromActions(runner, REPO, OWNER, KEEP_ALL)).toEqual({
      events: [],
      warnings: [],
    });
  });

  it("hands the filter the comments, named as the repository's issue comments", async () => {
    const keep = vi.fn(KEEP_ALL);
    const comments = [comment(OWNER)];

    await fromActions(runnerWith(comments), REPO, OWNER, keep);

    expect(keep).toHaveBeenCalledWith(
      comments,
      "the repository's issue comments",
    );
  });

  it("returns the filter's refusal in place of any event", async () => {
    expect(
      await fromActions(runnerWith([comment(OWNER)]), REPO, OWNER, () => "no"),
    ).toBe("no");
  });

  it("makes the same gh calls whatever the filter keeps", async () => {
    const kept = runnerWith([comment(OWNER)]);
    const dropped = runnerWith([comment(OWNER)]);

    await fromActions(kept, REPO, OWNER, KEEP_ALL);
    await fromActions(dropped, REPO, OWNER, () => []);

    expect(kept.calls.map((call) => call.args)).toEqual(
      dropped.calls.map((call) => call.args),
    );
    expect(kept.calls[0]).toMatchObject({
      command: "gh",
      args: ["api", COMMENTS],
    });
  });
});
