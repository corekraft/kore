import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { answerOf, parseTestIssues } from "./github-mock.js";

const issues = parseTestIssues(
  readFileSync(new URL("./github-issues.json", import.meta.url), "utf8"),
);
const repository = "/repos/corekraft/kore";

test("the server gives issue 1 with its author", () => {
  const answer = answerOf(issues, `${repository}/issues/1`);
  expect(answer.status).toBe(200);
  expect(JSON.parse(answer.body)).toMatchObject({
    number: 1,
    title: "Read one issue from the GitHub mock",
    user: { login: "junners" },
  });
});

test("the server gives the account type of an author, Bot for a bot login and User for a person", () => {
  const text = JSON.stringify({
    repository: "corekraft/kore",
    issues: [
      {
        number: 4,
        title: "Bot issue",
        body: "Test issue 4.",
        author: "dependabot[bot]",
        labels: [],
        blockedBy: [],
      },
      {
        number: 5,
        title: "Person issue",
        body: "Test issue 5.",
        author: "junners",
        labels: [],
        blockedBy: [],
      },
    ],
  });
  const accounts = parseTestIssues(text);
  expect(
    JSON.parse(answerOf(accounts, `${repository}/issues/4`).body).user,
  ).toEqual({
    login: "dependabot[bot]",
    type: "Bot",
  });
  expect(
    JSON.parse(answerOf(accounts, `${repository}/issues/5`).body).user,
  ).toEqual({
    login: "junners",
    type: "User",
  });
});

test("the server gives the labels and the text of an issue", () => {
  const body = JSON.parse(answerOf(issues, `${repository}/issues/2`).body);
  expect(body).toMatchObject({
    body: "Test issue 2. It is blocked by issue 1.",
    labels: [{ name: "needs-triage" }],
  });
});

test("a number the file does not have answers Not Found", () => {
  const answer = answerOf(issues, `${repository}/issues/99`);
  expect(answer.status).toBe(404);
  expect(JSON.parse(answer.body)).toMatchObject({ message: "Not Found" });
});

test("a repository the file does not have answers Not Found", () => {
  const answer = answerOf(issues, "/repos/someone/else/issues/1");
  expect(answer.status).toBe(404);
  expect(JSON.parse(answer.body)).toMatchObject({ message: "Not Found" });
});

test("the blocked-by route gives the issues that block the issue, and an empty list when none does", () => {
  const blocked = answerOf(
    issues,
    `${repository}/issues/2/dependencies/blocked_by`,
  );
  expect(blocked.status).toBe(200);
  expect(
    JSON.parse(blocked.body).map((issue: { number: number }) => issue.number),
  ).toEqual([1]);
  const unblocked = answerOf(
    issues,
    `${repository}/issues/1/dependencies/blocked_by`,
  );
  expect(JSON.parse(unblocked.body)).toEqual([]);
});

test("a path the server does not serve names the paths it serves", () => {
  const answer = answerOf(issues, `${repository}/pulls/1`);
  expect(answer.status).toBe(404);
  expect(answer.body).toContain(`${repository}/issues/{number}`);
});

test("the health route answers ok", () => {
  expect(answerOf(issues, "/health")).toMatchObject({
    status: 200,
    body: "ok\n",
  });
});

test("the file refuses an issue with no title, and names the issue", () => {
  const text = JSON.stringify({
    repository: "corekraft/kore",
    issues: [
      {
        number: 3,
        body: "Test issue 3.",
        author: "junners",
        labels: [],
        blockedBy: [],
      },
    ],
  });
  expect(() => parseTestIssues(text)).toThrow(
    "Issue 3 in github-issues.json has no title. Give it a title, then start the mock again.",
  );
});

test("the file refuses a blocker that the file does not have, and names both issues", () => {
  const text = JSON.stringify({
    repository: "corekraft/kore",
    issues: [
      {
        number: 2,
        title: "Blocked",
        body: "Test issue 2.",
        author: "junners",
        labels: [],
        blockedBy: [7],
      },
    ],
  });
  expect(() => parseTestIssues(text)).toThrow(
    "Issue 2 in github-issues.json is blocked by issue 7, which the file does not have. Add issue 7 to the file, or remove it from blockedBy, then start the mock again.",
  );
});

test("the file refuses text that is not JSON, and names the file and the fix", () => {
  expect(() => parseTestIssues("{")).toThrow(
    "github-issues.json is not valid JSON: ",
  );
  expect(() => parseTestIssues("{")).toThrow(
    "Fix its syntax, then start the mock again.",
  );
});

test("the file refuses a file with no issues list, and names the fix", () => {
  expect(() =>
    parseTestIssues(JSON.stringify({ repository: "corekraft/kore" })),
  ).toThrow(
    "github-issues.json has no issues list. Add an issues list, then start the mock again.",
  );
});

test("the file refuses an issue with no labels, and names the issue", () => {
  const text = JSON.stringify({
    repository: "corekraft/kore",
    issues: [
      {
        number: 3,
        title: "Unlabelled",
        body: "Test issue 3.",
        author: "junners",
        blockedBy: [],
      },
    ],
  });
  expect(() => parseTestIssues(text)).toThrow(
    "Issue 3 in github-issues.json has no labels. Add labels to it, then start the mock again.",
  );
});

test("the lanes service reads the GitHub mock as its base address, and the github service runs the mock with its issues", () => {
  const compose = parse(
    readFileSync(new URL("./compose.yaml", import.meta.url), "utf8"),
  );
  expect(compose.services.lanes.environment).toMatchObject({
    LANES_GITHUB_BASE_URL: "http://github:8082",
  });
  expect(compose.services.github.command).toEqual([
    "node",
    "/app/github-mock.ts",
  ]);
  expect(compose.services.github.volumes).toEqual([
    "./github-mock.ts:/app/github-mock.ts:ro",
    "./github-issues.json:/app/github-issues.json:ro",
  ]);
  expect(compose.services.lanes.depends_on).toHaveProperty("github");
});
