import {
  issueAuthorsOf,
  type AuthorTrust,
  type MarkerAuthor,
} from "../marker-author/index.js";
import type { FrontierIssue } from "./exclusion.js";
import { GRILL_PREFIX, IDEA_MARKER } from "./labels.js";

export class FrontierError extends Error {}

export type GhRun = (args: string[]) => Promise<string>;

const PAGE_SIZE = 100;

const query = (repo: string) =>
  `query($cursor: String) { search(query: "repo:${repo} is:issue is:open label:ready-for-agent", type: ISSUE, first: ${PAGE_SIZE}, after: $cursor) { pageInfo { hasNextPage endCursor } nodes { ... on Issue { number title body createdAt labels(first: ${PAGE_SIZE}) { nodes { name } } assignees { totalCount } issueDependenciesSummary { blockedBy } subIssuesSummary { total } } } } }`;

interface Page {
  nodes: unknown[];
  hasNextPage: boolean;
  endCursor: string | undefined;
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : undefined;

const count = (value: unknown, key: string): number => {
  const found = record(value)?.[key];
  return typeof found === "number" ? found : 0;
};

const unreadable = () =>
  new FrontierError(
    "gh returned an unreadable issue search; rerun the command.",
  );

function parsePage(text: string): Page {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw unreadable();
  }
  const root = record(value);
  if (root?.["errors"] !== undefined) {
    const messages = (root["errors"] as unknown[])
      .map((e) => record(e)?.["message"])
      .filter((m): m is string => typeof m === "string");
    throw new FrontierError(
      `The issue search returned an error: ${messages.join("; ")}. Check the query and \`gh auth status\`, then rerun.`,
    );
  }
  const search = record(record(root?.["data"])?.["search"]);
  const pageInfo = record(search?.["pageInfo"]);
  const nodes = search?.["nodes"];
  if (pageInfo === undefined || !Array.isArray(nodes)) {
    throw unreadable();
  }
  const endCursor =
    typeof pageInfo["endCursor"] === "string"
      ? pageInfo["endCursor"]
      : undefined;
  return {
    nodes,
    hasNextPage: pageInfo["hasNextPage"] === true,
    endCursor,
  };
}

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : "";

function issueOf(node: unknown): FrontierIssue | undefined {
  const fields = record(node);
  if (fields === undefined || typeof fields["number"] !== "number") {
    return undefined;
  }
  const labels =
    (record(fields["labels"])?.["nodes"] as unknown[] | undefined) ?? [];
  return {
    number: fields["number"],
    title: textOf(fields["title"]),
    body: textOf(fields["body"]),
    createdAt: textOf(fields["createdAt"]),
    labels: labels
      .map((label) => textOf(record(label)?.["name"]))
      .filter((name) => name !== ""),
    assignees: count(fields["assignees"], "totalCount"),
    openBlockers: count(fields["issueDependenciesSummary"], "blockedBy"),
    subIssues: count(fields["subIssuesSummary"], "total"),
  };
}

async function withAuthors(
  run: GhRun,
  repo: string,
  issues: FrontierIssue[],
): Promise<FrontierIssue[]> {
  const read = issueAuthorsOf(
    await run([
      "api",
      `repos/${repo}/issues?state=open&labels=ready-for-agent&per_page=100`,
      "--paginate",
      "--slurp",
    ]),
    repo,
  );
  if ("error" in read) {
    throw new FrontierError(read.error);
  }
  return issues.map((issue) => ({
    ...issue,
    author: authorOf(issue, read.value),
  }));
}

function authorOf(
  issue: FrontierIssue,
  authors: ReadonlyMap<number, MarkerAuthor | null>,
): MarkerAuthor | null {
  const found = authors.get(issue.number);
  if (found !== undefined) {
    return found;
  }
  const body = issue.body.trimStart();
  if (body.startsWith(IDEA_MARKER) || body.startsWith(GRILL_PREFIX)) {
    throw new FrontierError(
      `Issue #${issue.number} changed during the read, so its author cannot be checked. Rerun the command.`,
    );
  }
  return null;
}

export async function readReadyIssues(
  run: GhRun,
  repo: string,
  trust: AuthorTrust | undefined,
): Promise<FrontierIssue[]> {
  const issues: FrontierIssue[] = [];
  let cursor: string | undefined;
  for (;;) {
    const args = ["api", "graphql", "-f", `query=${query(repo)}`];
    if (cursor !== undefined) {
      args.push("-f", `cursor=${cursor}`);
    }
    const page = parsePage(await run(args));
    for (const node of page.nodes) {
      const issue = issueOf(node);
      if (issue !== undefined) {
        issues.push(issue);
      }
    }
    if (!page.hasNextPage) {
      return trust === undefined ? issues : withAuthors(run, repo, issues);
    }
    if (page.endCursor === undefined) {
      throw new FrontierError(
        "The issue search said more pages follow but gave no cursor; rerun the command.",
      );
    }
    cursor = page.endCursor;
  }
}
