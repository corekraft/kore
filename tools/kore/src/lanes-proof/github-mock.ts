import { createServer, type Server } from "node:http";

export interface GitHubMockIssue {
  number: number;
  title: string;
  text: string;
  author: string;
  labels: string[];
  blockedBy: number[];
}

export interface GitHubMockStore {
  repository: string;
  issues: GitHubMockIssue[];
}

export interface GitHubMockAnswer {
  status: number;
  body: unknown;
}

const unsupportedNamesFile =
  "Add the route in tools/kore/src/lanes-proof/github-mock.ts, then run the test again.";

export function loadGitHubIssues(text: string): GitHubMockStore {
  let parsed: GitHubMockStore;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(
      `The GitHub mock file is not JSON: ${cause}. Fix tools/kore/src/lanes-proof/github-issues.json, then start the mock again.`,
    );
  }
  if (typeof parsed.repository !== "string" || !Array.isArray(parsed.issues)) {
    throw new Error(
      `The GitHub mock file needs a "repository" text and an "issues" list. Add them to tools/kore/src/lanes-proof/github-issues.json, then start the mock again.`,
    );
  }
  const numbers = new Set(parsed.issues.map((issue) => issue.number));
  for (const issue of parsed.issues) {
    const unknown = issue.blockedBy.find((number) => !numbers.has(number));
    if (unknown !== undefined) {
      throw new Error(
        `Issue ${issue.number} is blocked by issue ${unknown}, which the GitHub mock file does not have. Add issue ${unknown} to tools/kore/src/lanes-proof/github-issues.json, or remove it from the blockers of issue ${issue.number}.`,
      );
    }
  }
  return parsed;
}

export function answerGitHubRead(
  store: GitHubMockStore,
  path: string,
): GitHubMockAnswer {
  const [pathname = ""] = path.split("?");
  const prefix = `/repos/${store.repository}/issues/`;
  if (!pathname.startsWith(prefix)) {
    return unsupported(pathname);
  }
  const [numberText = "", ...rest] = pathname.slice(prefix.length).split("/");
  const issue = store.issues.find(
    (candidate) => String(candidate.number) === numberText,
  );
  if (issue === undefined) {
    return { status: 404, body: { message: "Not Found" } };
  }
  if (rest.length === 0) {
    return { status: 200, body: issueBody(store, issue) };
  }
  if (rest.join("/") === "dependencies/blocked_by") {
    const blockers = issue.blockedBy.flatMap((number) => {
      const blocker = store.issues.find((candidate) => candidate.number === number);
      return blocker === undefined ? [] : [issueBody(store, blocker)];
    });
    return { status: 200, body: blockers };
  }
  return unsupported(pathname);
}

export function serveGitHubMock(
  store: GitHubMockStore,
  port: number,
): Promise<Server> {
  const server = createServer((request, response) => {
    const answer =
      request.method === "GET"
        ? answerGitHubRead(store, request.url ?? "")
        : {
            status: 405,
            body: {
              message: `No mock route for ${request.method ?? "this method"}. The mock answers GET requests only. Send a GET request instead.`,
            },
          };
    response.writeHead(answer.status, { "content-type": "application/json" });
    response.end(JSON.stringify(answer.body));
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, () => resolve(server));
  });
}

function issueBody(store: GitHubMockStore, issue: GitHubMockIssue) {
  return {
    number: issue.number,
    title: issue.title,
    body: issue.text,
    state: "open",
    user: { login: issue.author },
    labels: issue.labels.map((name) => ({ name })),
    assignees: [],
    html_url: `https://github.com/${store.repository}/issues/${issue.number}`,
  };
}

function unsupported(path: string): GitHubMockAnswer {
  return {
    status: 501,
    body: {
      message: `No mock route for GET ${path}. The mock answers issue reads and blocker reads only. ${unsupportedNamesFile}`,
    },
  };
}
