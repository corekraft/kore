import type { FakeResponse } from "../../src/testing/index.js";

export const judgeApproval = (commit: string) => ({
  author: { login: "kore-judge" },
  state: "APPROVED",
  body: "sender: judge kore-judge (judge approve)",
  commit: { oid: commit },
  submittedAt: "2025-12-30T00:00:00Z",
});

export const reviewsPath = (repo: string, pr = 42) =>
  `repos/${repo}/pulls/${pr}/reviews`;

export const restReviewsResponse = (commit: string): FakeResponse => ({
  match: (c, a) =>
    c === "gh" && a[0] === "api" && a.some((x) => x.endsWith("/reviews")),
  result: {
    stdout: JSON.stringify([
      [
        {
          state: "APPROVED",
          body: "sender: judge kore-judge (judge approve)",
          commit_id: commit,
          submitted_at: "2025-12-30T00:00:00Z",
          user: { login: "kore-judge[bot]", id: 271, type: "Bot" },
        },
      ],
    ]),
  },
});
