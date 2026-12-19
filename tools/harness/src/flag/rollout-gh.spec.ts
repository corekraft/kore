import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { mirrorReturnNotice, type ReturnNotice } from "./notice-mirror.js";
import { rolloutGhOf } from "./rollout-gh.js";

const REPO = "corekraft/kore";
const TICKET = 7001;
const BODY =
  "For the flag owner role.\n\nreturn-notice: app-delivery percentage 42\n";
const VIEW_ARGS = [
  "issue",
  "view",
  "7001",
  "--repo",
  "corekraft/kore",
  "--json",
  "comments",
];
const COMMENT_ARGS = [
  "issue",
  "comment",
  "7001",
  "--repo",
  "corekraft/kore",
  "--body-file",
  "-",
];
const NOTICE: ReturnNotice = {
  flag: "app-delivery",
  stage: "percentage",
  record_id: 42,
  opened_at: "2026-12-18T21:44:20-07:00",
};

function runnerAnswering(
  result: { stdout?: string; stderr?: string; code?: number } = {},
) {
  const run = vi.fn<Runner["run"]>();
  run.mockResolvedValue({
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    code: result.code ?? 0,
  });
  return { run, runner: { run } };
}

function commentStore() {
  const comments: { url: string; body: string }[] = [];
  const run = vi.fn<Runner["run"]>(async (_command, args, options) => {
    if (args[1] === "view") {
      return { stdout: JSON.stringify({ comments }), stderr: "", code: 0 };
    }
    const url = `https://github.com/corekraft/kore/issues/7001#issuecomment-${comments.length + 1}`;
    comments.push({ url, body: options?.input ?? "" });
    return { stdout: `${url}\n`, stderr: "", code: 0 };
  });
  return { run, runner: { run }, comments };
}

describe("rolloutGhOf reads the comments of a ticket", () => {
  it("reads the comments with one gh issue view for the repository", async () => {
    const { run, runner } = runnerAnswering({
      stdout: JSON.stringify({ comments: [] }),
    });

    await rolloutGhOf(runner, REPO).listComments(TICKET);

    expect(run.mock.calls).toEqual([["gh", VIEW_ARGS]]);
  });

  it("returns the url and body of each comment, in the order gh gives them", async () => {
    const { runner } = runnerAnswering({
      stdout: JSON.stringify({
        comments: [
          {
            url: "https://github.com/corekraft/kore/issues/7001#issuecomment-1",
            body: "first",
            author: { login: "someone" },
          },
          {
            url: "https://github.com/corekraft/kore/issues/7001#issuecomment-2",
            body: "second",
            createdAt: "2026-12-18T21:45:00Z",
          },
        ],
      }),
    });

    expect(await rolloutGhOf(runner, REPO).listComments(TICKET)).toEqual([
      {
        url: "https://github.com/corekraft/kore/issues/7001#issuecomment-1",
        body: "first",
      },
      {
        url: "https://github.com/corekraft/kore/issues/7001#issuecomment-2",
        body: "second",
      },
    ]);
  });

  it("returns an empty list for a ticket with no comment", async () => {
    const { runner } = runnerAnswering({
      stdout: JSON.stringify({ comments: [] }),
    });

    expect(await rolloutGhOf(runner, REPO).listComments(TICKET)).toEqual([]);
  });
});

describe("rolloutGhOf refuses an answer it cannot use", () => {
  it("throws an error that names the ticket and the stderr when gh view exits non-zero", async () => {
    const { runner } = runnerAnswering({
      stderr: "HTTP 404: Not Found\n",
      code: 1,
    });

    await expect(
      rolloutGhOf(runner, REPO).listComments(TICKET),
    ).rejects.toThrow(
      new Error(
        "gh issue view failed for ticket #7001: HTTP 404: Not Found. Check gh auth status, then run the command again.",
      ),
    );
  });

  it.each([
    ["stdout that is not JSON", "not json"],
    ["JSON with no comments array", JSON.stringify({ items: [] })],
    [
      "a comment with no body",
      JSON.stringify({
        comments: [{ url: "https://github.com/corekraft/kore/issues/7001#x" }],
      }),
    ],
    [
      "a comment with no url",
      JSON.stringify({ comments: [{ body: "no link" }] }),
    ],
  ])("throws the unreadable error for %s", async (_label, stdout) => {
    const { runner } = runnerAnswering({ stdout });

    await expect(
      rolloutGhOf(runner, REPO).listComments(TICKET),
    ).rejects.toThrow(
      new Error(
        "gh returned unreadable comments for ticket #7001. Run the command again.",
      ),
    );
  });
});

describe("rolloutGhOf writes a comment on a ticket", () => {
  it("posts the body on stdin, so the body is not in the argument list", async () => {
    const { run, runner } = runnerAnswering({
      stdout: "https://github.com/corekraft/kore/issues/7001#issuecomment-9\n",
    });

    await rolloutGhOf(runner, REPO).createComment(TICKET, BODY);

    expect(run.mock.calls).toEqual([["gh", COMMENT_ARGS, { input: BODY }]]);
  });

  it("returns the trimmed url from stdout, with the body it posted", async () => {
    const { runner } = runnerAnswering({
      stdout:
        "  https://github.com/corekraft/kore/issues/7001#issuecomment-9\n",
    });

    expect(await rolloutGhOf(runner, REPO).createComment(TICKET, BODY)).toEqual(
      {
        url: "https://github.com/corekraft/kore/issues/7001#issuecomment-9",
        body: BODY,
      },
    );
  });

  it("throws an error that names the ticket and the stderr when gh comment exits non-zero", async () => {
    const { runner } = runnerAnswering({
      stderr: "could not add comment\n",
      code: 1,
    });

    await expect(
      rolloutGhOf(runner, REPO).createComment(TICKET, BODY),
    ).rejects.toThrow(
      new Error(
        "gh issue comment failed for ticket #7001: could not add comment. Check gh auth status, then run the command again.",
      ),
    );
  });
});

describe("rolloutGhOf works with mirrorReturnNotice", () => {
  it("writes one comment for a notice, then none when the marker is already on the ticket", async () => {
    const store = commentStore();
    const gh = rolloutGhOf(store.runner, REPO);

    const first = await mirrorReturnNotice(NOTICE, TICKET, gh);
    const second = await mirrorReturnNotice(NOTICE, TICKET, gh);

    expect(first?.url).toBe(
      "https://github.com/corekraft/kore/issues/7001#issuecomment-1",
    );
    expect(second).toBeUndefined();
    expect(store.comments).toHaveLength(1);
    expect(store.comments[0]?.body).toContain(
      "return-notice: app-delivery percentage 42",
    );
  });
});
