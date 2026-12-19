import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { ownerItemComments } from "./flag-app-hold-sync-comments.js";

const REPO = "corekraft/kore";
const ISSUE_URL = "https://github.com/corekraft/kore/issues/1923";
const HOLD = {
  author: { login: "corekraft" },
  body: "hold all",
  createdAt: "2026-01-01T10:00:00Z",
  url: `${ISSUE_URL}#issuecomment-101`,
};
const RESUME = {
  author: { login: "corekraft" },
  body: "resume",
  createdAt: "2026-01-01T11:00:00Z",
  url: `${ISSUE_URL}#issuecomment-102`,
};

function runnerAnswering(stdout: string) {
  return {
    run: vi.fn(async (): Promise<RunResult> => ({
      code: 0,
      stdout,
      stderr: "",
    })),
  } satisfies Runner;
}

describe("harness flag app hold-sync comments", () => {
  it("keeps only the login, body, creation time and url of each gh comment", async () => {
    const runner = runnerAnswering(
      JSON.stringify({
        comments: [{ ...HOLD, id: "node-101", authorAssociation: "OWNER" }],
      }),
    );

    expect(await ownerItemComments(runner, REPO)).toStrictEqual({
      comments: [
        {
          login: "corekraft",
          body: "hold all",
          at: HOLD.createdAt,
          url: HOLD.url,
        },
      ],
    });
  });

  it("keeps the comments in the order that gh printed them", async () => {
    const runner = runnerAnswering(
      JSON.stringify({ comments: [HOLD, RESUME] }),
    );

    expect(await ownerItemComments(runner, REPO)).toStrictEqual({
      comments: [
        {
          login: "corekraft",
          body: "hold all",
          at: HOLD.createdAt,
          url: HOLD.url,
        },
        {
          login: "corekraft",
          body: "resume",
          at: RESUME.createdAt,
          url: RESUME.url,
        },
      ],
    });
  });

  it("returns an empty list when the issue has no comments", async () => {
    const runner = runnerAnswering(JSON.stringify({ comments: [] }));

    expect(await ownerItemComments(runner, REPO)).toStrictEqual({
      comments: [],
    });
  });

  it("reads a comment without a body as an empty body", async () => {
    const { body: _body, ...bodiless } = HOLD;
    const runner = runnerAnswering(JSON.stringify({ comments: [bodiless] }));

    expect(await ownerItemComments(runner, REPO)).toStrictEqual({
      comments: [
        {
          login: "corekraft",
          body: "",
          at: HOLD.createdAt,
          url: HOLD.url,
        },
      ],
    });
  });
});
