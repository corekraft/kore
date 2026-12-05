import type { Runner } from "../runtime/index.js";
import type { IssueInput, IssueState } from "./graph.js";
import { clean, send, type Answer, type Reader } from "./graph-graphql.js";
import { GraphReadError, record, unreadable } from "./graph-read-shared.js";

interface Cap {
  readonly key: string;
  readonly noun: string;
  readonly limit: number;
}

const PAGE_SIZE = 100;
const LOOKUP_SIZE = 50;
const LABELS: Cap = { key: "labels", noun: "labels", limit: 50 };
const ASSIGNEES: Cap = { key: "assignees", noun: "assignees", limit: 10 };
const BLOCKERS: Cap = { key: "blockedBy", noun: "blocked-by links", limit: 50 };
const OPEN_WHAT = "the open issues";
const BLOCKERS_WHAT = "the issues that block them";

const ISSUE_FIELDS = `
  number
  state
  body
  createdAt
  ${LABELS.key}(first: ${LABELS.limit}) { totalCount nodes { name } }
  ${ASSIGNEES.key}(first: ${ASSIGNEES.limit}) { totalCount nodes { login } }
  ${BLOCKERS.key}(first: ${BLOCKERS.limit}) { totalCount nodes { number } }
`;

const OPEN_PAGE_QUERY = `query($owner: String!, $name: String!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    issues(states: OPEN, first: ${PAGE_SIZE}, after: $cursor, orderBy: {field: CREATED_AT, direction: DESC}) {
      pageInfo { hasNextPage endCursor }
      nodes { ${ISSUE_FIELDS} }
    }
  }
}`;

const lookupQuery = (
  numbers: readonly number[],
) => `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
${numbers.map((number, k) => `    i${k}: issue(number: ${number}) { ${ISSUE_FIELDS} }`).join("\n")}
  }
}`;

interface Fetched {
  readonly number: number;
  readonly state: IssueState;
  readonly labels: readonly string[];
  readonly body: string;
  readonly assignees: readonly string[];
  readonly createdAt: string;
  readonly blockedBy: readonly number[];
}

export async function readOpenGraph(
  runner: Runner,
  repo: string,
): Promise<IssueInput[]> {
  const reader = readerOf(runner, repo);
  const found = new Map<number, Fetched>();
  for (const issue of await openIssues(reader)) {
    if (!found.has(issue.number)) {
      found.set(issue.number, issue);
    }
  }
  for (
    let missing = missingBlockers(found);
    missing.length > 0;
    missing = missingBlockers(found)
  ) {
    for (const issue of await lookup(reader, missing.slice(0, LOOKUP_SIZE))) {
      found.set(issue.number, issue);
    }
  }
  return [...found.values()].map(graphInputOf);
}

function readerOf(runner: Runner, repo: string): Reader {
  const [owner = "", name = "", ...rest] = repo.split("/");
  if (owner === "" || name === "" || rest.length > 0) {
    throw new GraphReadError(
      `The repository ${repo} is not owner/name, so the graph cannot be read. Check the checkout's remote, then rerun.`,
    );
  }
  return { runner, repo, owner, name };
}

async function openIssues(reader: Reader): Promise<Fetched[]> {
  const issues: Fetched[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (;;) {
    const variables = cursor === undefined ? {} : { cursor };
    const answer = await send(reader, OPEN_PAGE_QUERY, variables, OPEN_WHAT);
    const page = pageOf(clean(answer, OPEN_WHAT));
    issues.push(...page.nodes.map((node) => issueOf(node, OPEN_WHAT)));
    if (!page.hasNext) {
      return issues;
    }
    if (page.endCursor === undefined || seen.has(page.endCursor)) {
      throw unreadable(OPEN_WHAT);
    }
    seen.add(page.endCursor);
    cursor = page.endCursor;
  }
}

function pageOf(data: Record<string, unknown>) {
  const connection = record(record(data["repository"])?.["issues"]);
  const info = record(connection?.["pageInfo"]);
  const nodes = connection?.["nodes"];
  if (
    info === undefined ||
    !Array.isArray(nodes) ||
    typeof info["hasNextPage"] !== "boolean"
  ) {
    throw unreadable(OPEN_WHAT);
  }
  const endCursor = info["endCursor"];
  return {
    nodes,
    hasNext: info["hasNextPage"],
    endCursor: typeof endCursor === "string" ? endCursor : undefined,
  };
}

async function lookup(
  reader: Reader,
  numbers: readonly number[],
): Promise<Fetched[]> {
  const answer = await send(reader, lookupQuery(numbers), {}, BLOCKERS_WHAT);
  const repository = record(answer.data?.["repository"]);
  for (const [k, number] of numbers.entries()) {
    if (repository?.[`i${k}`] === null && notFoundAt(answer, `i${k}`)) {
      throw new GraphReadError(
        `Issue #${number} was not found in ${reader.repo}. Check the issue number and the repository, then read the graph again.`,
      );
    }
  }
  const found = record(clean(answer, BLOCKERS_WHAT)["repository"]);
  return numbers.map((number, k) => {
    const issue = issueOf(found?.[`i${k}`], BLOCKERS_WHAT);
    if (issue.number !== number) {
      throw unreadable(BLOCKERS_WHAT);
    }
    return issue;
  });
}

function notFoundAt(answer: Answer, alias: string): boolean {
  return answer.errors.some((error) => {
    const fields = record(error);
    const path = fields?.["path"];
    return (
      fields?.["type"] === "NOT_FOUND" &&
      Array.isArray(path) &&
      path.length === 2 &&
      path[0] === "repository" &&
      path[1] === alias
    );
  });
}

function issueOf(value: unknown, what: string): Fetched {
  const fields = record(value);
  const number = fields?.["number"];
  const state = fields?.["state"];
  const body = fields?.["body"];
  const createdAt = fields?.["createdAt"];
  if (
    fields === undefined ||
    typeof number !== "number" ||
    typeof body !== "string" ||
    typeof createdAt !== "string" ||
    (state !== "OPEN" && state !== "CLOSED")
  ) {
    throw unreadable(what);
  }
  return {
    number,
    state: state === "OPEN" ? "open" : "closed",
    labels: textsOf(nodesOf(fields, LABELS, number, what), "name", what),
    assignees: textsOf(nodesOf(fields, ASSIGNEES, number, what), "login", what),
    blockedBy: numbersOf(nodesOf(fields, BLOCKERS, number, what), what),
    body,
    createdAt,
  };
}

function nodesOf(
  fields: Record<string, unknown>,
  cap: Cap,
  number: number,
  what: string,
): unknown[] {
  const connection = record(fields[cap.key]);
  const nodes = connection?.["nodes"];
  const total = connection?.["totalCount"];
  if (!Array.isArray(nodes) || typeof total !== "number") {
    throw unreadable(what);
  }
  if (total > nodes.length) {
    throw new GraphReadError(
      `Issue #${number} has ${total} ${cap.noun}, and the graph reads at most ${cap.limit}, so it cannot be read whole. Page its ${cap.noun} in graph-open.ts, then rerun.`,
    );
  }
  return nodes;
}

function textsOf(
  nodes: readonly unknown[],
  field: string,
  what: string,
): string[] {
  return nodes.map((node) => {
    const value = record(node)?.[field];
    if (typeof value !== "string") {
      throw unreadable(what);
    }
    return value;
  });
}

function numbersOf(nodes: readonly unknown[], what: string): number[] {
  return nodes.map((node) => {
    const value = record(node)?.["number"];
    if (typeof value !== "number") {
      throw unreadable(what);
    }
    return value;
  });
}

function missingBlockers(found: ReadonlyMap<number, Fetched>): number[] {
  const missing = new Set<number>();
  for (const issue of found.values()) {
    for (const blocker of issue.blockedBy) {
      if (!found.has(blocker)) {
        missing.add(blocker);
      }
    }
  }
  return [...missing];
}

function graphInputOf(issue: Fetched): IssueInput {
  return {
    number: issue.number,
    state: issue.state,
    labels: issue.labels,
    body: issue.body,
    blockedBy: issue.blockedBy,
    assignees: issue.assignees,
    createdAt: issue.createdAt,
  };
}
