import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { answerGitHubRead, loadGitHubIssues } from "./github-mock.js";

const issues = loadGitHubIssues(
  readFileSync(new URL("./github-issues.json", import.meta.url), "utf8"),
);
const repository = "/repos/corekraft/kore";

test("gives issue 1 with its title and its author", () => {
  const answer = answerGitHubRead(issues, `${repository}/issues/1`);

  expect(answer.status).toBe(200);
  expect(answer.body).toMatchObject({
    number: 1,
    title: "Read this test issue",
    user: { login: "lanes-proof-tester" },
  });
});

test("answers not found for an issue the file does not have", () => {
  const answer = answerGitHubRead(issues, `${repository}/issues/999`);

  expect(answer.status).toBe(404);
  expect(answer.body).toMatchObject({ message: "Not Found" });
});

test("lists the blockers of an issue as issues", () => {
  const answer = answerGitHubRead(
    issues,
    `${repository}/issues/2/dependencies/blocked_by`,
  );

  expect(answer.status).toBe(200);
  expect(answer.body).toEqual([expect.objectContaining({ number: 1 })]);
});

test("refuses a route the mock does not answer and names the file to change", () => {
  const answer = answerGitHubRead(issues, `${repository}/pulls`);

  expect(answer.status).toBe(501);
  expect(answer.body).toMatchObject({
    message: expect.stringContaining("tools/kore/src/lanes-proof/github-mock.ts"),
  });
});
