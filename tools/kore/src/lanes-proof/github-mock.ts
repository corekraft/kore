import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

export interface TestIssue {
  number: number;
  title: string;
  body: string;
  author: string;
  labels: string[];
  blockedBy: number[];
}

export interface TestIssues {
  repository: string;
  issues: TestIssue[];
}

export interface Answer {
  status: number;
  type: string;
  body: string;
}

const issuePath =
  /^\/repos\/([^/]+)\/([^/]+)\/issues\/(\d+)(\/dependencies\/blocked_by)?$/;

const missingField = (issue: TestIssue, field: string) =>
  new Error(
    `Issue ${issue.number} in github-issues.json has no ${field}. Add ${field} to it, then start the mock again.`,
  );

export function parseTestIssues(text: string): TestIssues {
  let parsed: TestIssues;
  try {
    parsed = JSON.parse(text) as TestIssues;
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(
      `github-issues.json is not valid JSON: ${cause}. Fix its syntax, then start the mock again.`,
    );
  }
  if (!Array.isArray(parsed.issues)) {
    throw new Error(
      "github-issues.json has no issues list. Add an issues list, then start the mock again.",
    );
  }
  const numbers = new Set(parsed.issues.map((issue) => issue.number));
  for (const issue of parsed.issues) {
    if (typeof issue.title !== "string" || issue.title.trim() === "") {
      throw new Error(
        `Issue ${issue.number} in github-issues.json has no title. Give it a title, then start the mock again.`,
      );
    }
    for (const field of ["body", "author"] as const) {
      if (typeof issue[field] !== "string") {
        throw missingField(issue, field);
      }
    }
    for (const field of ["labels", "blockedBy"] as const) {
      if (!Array.isArray(issue[field])) {
        throw missingField(issue, field);
      }
    }
    for (const blocker of issue.blockedBy) {
      if (!numbers.has(blocker)) {
        throw new Error(
          `Issue ${issue.number} in github-issues.json is blocked by issue ${blocker}, which the file does not have. Add issue ${blocker} to the file, or remove it from blockedBy, then start the mock again.`,
        );
      }
    }
  }
  return parsed;
}

const json = (status: number, value: unknown): Answer => ({
  status,
  type: "application/json",
  body: `${JSON.stringify(value)}\n`,
});

const notFound = (): Answer =>
  json(404, {
    message: "Not Found",
    documentation_url: "https://docs.github.com/rest",
    status: "404",
  });

const accountTypeOf = (login: string): "Bot" | "User" =>
  login.endsWith("[bot]") ? "Bot" : "User";

function issueView(data: TestIssues, issue: TestIssue) {
  return {
    number: issue.number,
    title: issue.title,
    body: issue.body,
    state: "open",
    html_url: `https://github.com/${data.repository}/issues/${issue.number}`,
    user: { login: issue.author, type: accountTypeOf(issue.author) },
    labels: issue.labels.map((name) => ({ name })),
  };
}

export function answerOf(data: TestIssues, path: string): Answer {
  if (path === "/health") {
    return { status: 200, type: "text/plain", body: "ok\n" };
  }
  const match = issuePath.exec(path);
  if (match === null) {
    return {
      status: 404,
      type: "text/plain",
      body: `No route at ${path}. The routes are /health, /repos/${data.repository}/issues/{number} and /repos/${data.repository}/issues/{number}/dependencies/blocked_by.\n`,
    };
  }
  const [, owner, repo, number, blockedBy] = match;
  if (`${owner}/${repo}` !== data.repository) {
    return notFound();
  }
  const issue = data.issues.find(
    (candidate) => candidate.number === Number(number),
  );
  if (issue === undefined) {
    return notFound();
  }
  if (blockedBy === undefined) {
    return json(200, issueView(data, issue));
  }
  const blockers = issue.blockedBy.flatMap((blocker) => {
    const found = data.issues.find((candidate) => candidate.number === blocker);
    return found === undefined ? [] : [issueView(data, found)];
  });
  return json(200, blockers);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const file = "/app/github-issues.json";
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(
      `The test issues could not be read at ${file}: ${cause}. Mount github-issues.json at that path, then start the mock again.`,
    );
  }
  const data = parseTestIssues(text);
  createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://github");
    const answer = answerOf(data, url.pathname);
    response.writeHead(answer.status, { "content-type": answer.type });
    response.end(answer.body);
  }).listen(Number(process.env.PORT ?? 8082), "0.0.0.0");
}
