import type { FakeResponse } from "../../src/testing/index.js";

export const commentsPath = (repo: string, pr = 42) =>
  `repos/${repo}/issues/${pr}/comments`;

export interface RestGivenComment {
  body: string;
  author?: string;
  createdAt?: string;
}

export const restCommentsResponse = (
  comments: readonly RestGivenComment[],
  reviewer: string,
): FakeResponse => ({
  match: (c, a) =>
    c === "gh" && a[0] === "api" && a.some((x) => x.endsWith("/comments")),
  result: {
    stdout: JSON.stringify([
      comments.map((c) => ({
        body: c.body,
        user: { login: c.author ?? reviewer, type: "User" },
        performed_via_github_app: null,
        created_at: c.createdAt ?? "2026-01-02T00:00:00Z",
      })),
    ]),
  },
});
