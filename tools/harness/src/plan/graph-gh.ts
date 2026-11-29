import type { Runner, RunResult } from "../runtime/index.js";
import type { IssueInput, IssueState } from "./graph.js";

/**
 * What the graph reads from GitHub: a feature (a parent and its sub-issues), the
 * open issues carrying a label, or every open issue. Every issue a selected one is
 * blocked by is read too, so the graph input is complete (ADR 0192).
 */
export type GraphSelection =
  | { readonly kind: "feature"; readonly parent: number }
  | { readonly kind: "label"; readonly label: string }
  | { readonly kind: "open" };

/** A read the graph cannot use; the message says what to fix. */
export class GraphReadError extends Error {}

const PAGE_SIZE = 100;

/** The fields of a GitHub issue the graph model reads. */
interface RestIssue {
  readonly number: number;
  readonly state: IssueState;
  readonly labels: readonly string[];
  readonly body: string;
  readonly assignees?: readonly string[];
  readonly createdAt?: string;
}

interface Reader {
  readonly runner: Runner;
  readonly repo: string;
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const unreadable = (what: string) =>
  new GraphReadError(
    `gh returned an unreadable answer for ${what}; rerun the command.`,
  );

/**
 * Reads the issues the selection names, then every issue they are blocked by,
 * transitively, and returns them as the graph model's input. Only GET calls
 * reach GitHub.
 */
export async function readGraphIssues(
  runner: Runner,
  repo: string,
  selection: GraphSelection,
): Promise<IssueInput[]> {
  const reader: Reader = { runner, repo };
  const found = new Map<number, RestIssue>();
  for (const issue of await selectedIssues(reader, selection)) {
    found.set(issue.number, issue);
  }
  const links = new Map<number, number[]>();
  const queue = [...found.keys()];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    if (links.has(next)) {
      continue;
    }
    const blockers = await blockersOf(reader, next);
    links.set(next, blockers);
    for (const blocker of blockers) {
      if (!found.has(blocker)) {
        found.set(blocker, await readIssue(reader, blocker));
      }
      queue.push(blocker);
    }
  }
  return [...found.values()].map((issue) => ({
    number: issue.number,
    state: issue.state,
    labels: issue.labels,
    body: issue.body,
    blockedBy: links.get(issue.number) ?? [],
    ...(issue.assignees === undefined ? {} : { assignees: issue.assignees }),
    ...(issue.createdAt === undefined ? {} : { createdAt: issue.createdAt }),
  }));
}

async function selectedIssues(
  reader: Reader,
  selection: GraphSelection,
): Promise<RestIssue[]> {
  const { repo } = reader;
  if (selection.kind === "feature") {
    const parent = await readIssue(reader, selection.parent);
    const subs = await listAll(
      reader,
      `repos/${repo}/issues/${selection.parent}/sub_issues`,
      `the sub-issues of #${selection.parent}`,
      selection.parent,
    );
    return [parent, ...subs.map((item) => issueOf(item, "the sub-issues"))];
  }
  const endpoint =
    selection.kind === "label"
      ? `repos/${repo}/issues?state=open&labels=${encodeURIComponent(selection.label)}`
      : `repos/${repo}/issues?state=open`;
  const what =
    selection.kind === "label"
      ? `the issues labelled ${selection.label}`
      : "the open issues";
  const listed = await listAll(reader, endpoint, what);
  return listed
    .filter((item) => record(item)?.["pull_request"] === undefined)
    .map((item) => issueOf(item, what));
}

async function readIssue(reader: Reader, number: number): Promise<RestIssue> {
  const what = `issue #${number}`;
  const text = await get(
    reader,
    `repos/${reader.repo}/issues/${number}`,
    what,
    number,
  );
  return issueOf(parseJson(text, what), what);
}

async function blockersOf(reader: Reader, number: number): Promise<number[]> {
  const what = `the blocked-by links of #${number}`;
  const items = await listAll(
    reader,
    `repos/${reader.repo}/issues/${number}/dependencies/blocked_by`,
    what,
    number,
  );
  return items.map((item) => {
    const blocker = record(item)?.["number"];
    if (typeof blocker !== "number") {
      throw unreadable(what);
    }
    return blocker;
  });
}

/** One issue object from GitHub; anything else is an answer the graph cannot use. */
function issueOf(value: unknown, what: string): RestIssue {
  const fields = record(value);
  const number = fields?.["number"];
  const state = fields?.["state"];
  if (
    fields === undefined ||
    typeof number !== "number" ||
    (state !== "open" && state !== "closed")
  ) {
    throw unreadable(what);
  }
  const labels = Array.isArray(fields["labels"]) ? fields["labels"] : [];
  const body = fields["body"];
  const assignees = loginsOf(fields["assignees"]);
  const createdAt = fields["created_at"];
  return {
    number,
    state,
    labels: labels
      .map((label: unknown) => record(label)?.["name"])
      .filter((name): name is string => typeof name === "string"),
    body: typeof body === "string" ? body : "",
    ...(assignees === undefined ? {} : { assignees }),
    ...(typeof createdAt === "string" ? { createdAt } : {}),
  };
}

/** The assignee logins of an issue's `assignees` list; undefined when gh did not report the list. */
function loginsOf(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  return value.flatMap((user: unknown) => {
    const login = record(user)?.["login"];
    return typeof login === "string" ? [login] : [];
  });
}

/** Every item of a list endpoint, page by page, until a page comes back short. */
async function listAll(
  reader: Reader,
  endpoint: string,
  what: string,
  issue?: number,
): Promise<unknown[]> {
  const items: unknown[] = [];
  const joiner = endpoint.includes("?") ? "&" : "?";
  for (let page = 1; ; page += 1) {
    const text = await get(
      reader,
      `${endpoint}${joiner}per_page=${PAGE_SIZE}&page=${page}`,
      what,
      issue,
    );
    const value = parseJson(text, what);
    if (!Array.isArray(value)) {
      throw unreadable(what);
    }
    items.push(...value);
    if (value.length < PAGE_SIZE) {
      return items;
    }
  }
}

/** One GET of the REST API through gh; a failure becomes an error that says what to fix. */
async function get(
  reader: Reader,
  endpoint: string,
  what: string,
  issue?: number,
): Promise<string> {
  const done = await reader.runner.run("gh", [
    "api",
    "--method",
    "GET",
    endpoint,
  ]);
  if (done.code === 0) {
    return done.stdout;
  }
  throw failureOf(reader, done, what, issue);
}

function failureOf(
  reader: Reader,
  done: RunResult,
  what: string,
  issue: number | undefined,
): GraphReadError {
  const text = `${done.stderr}\n${done.stdout}`;
  if (issue !== undefined && /HTTP 404|Not Found/.test(text)) {
    return new GraphReadError(
      `Issue #${issue} was not found in ${reader.repo}. Check the issue number and the repository, then read the graph again.`,
    );
  }
  if (/rate limit|HTTP 429/i.test(text)) {
    return new GraphReadError(
      "GitHub's API rate limit is used up, so the graph cannot be read yet. Wait for it to reset (`gh api rate_limit` shows when), then rerun.",
    );
  }
  return new GraphReadError(
    `gh could not read ${what}: ${done.stderr.trim() || "no output"}. Check \`gh auth status\`, then rerun.`,
  );
}

function parseJson(text: string, what: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw unreadable(what);
  }
}
