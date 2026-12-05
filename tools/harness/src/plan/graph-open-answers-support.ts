import type { Answer } from "./graph-graphql.js";

export const CREATED = "2026-11-01T00:00:00Z";

export interface Stored {
  readonly number: number;
  readonly state: "OPEN" | "CLOSED";
  readonly labels?: readonly string[];
  readonly assignees?: readonly string[];
  readonly blockedBy?: readonly number[];
  readonly createdAt?: string | null;
  readonly raw?: Record<string, unknown>;
}

export const openIssue = (
  number: number,
  fields: Omit<Stored, "number" | "state"> = {},
): Stored => ({ number, state: "OPEN", ...fields });

export const closedIssue = (
  number: number,
  fields: Omit<Stored, "number" | "state"> = {},
): Stored => ({ number, state: "CLOSED", ...fields });

export const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

export const connection = (nodes: unknown[], totalCount = nodes.length) => ({
  totalCount,
  nodes,
});

export const answer = (data: unknown, errors: unknown[] = []): Answer => ({
  data: data as Record<string, unknown>,
  errors,
});

export const nodeOf = (issue: Stored) => ({
  number: issue.number,
  state: issue.state,
  body: `Body of ${issue.number}`,
  createdAt: issue.createdAt === undefined ? CREATED : issue.createdAt,
  labels: connection((issue.labels ?? []).map((name) => ({ name }))),
  assignees: connection((issue.assignees ?? []).map((login) => ({ login }))),
  blockedBy: connection((issue.blockedBy ?? []).map((number) => ({ number }))),
  ...issue.raw,
});

export function pageAnswer(
  issues: readonly Stored[],
  cursor: string | undefined,
): Answer {
  const listed = issues.filter((issue) => issue.state === "OPEN");
  const start = cursor === undefined ? 0 : Number(cursor.slice(1));
  const end = start + 100;
  return answer({
    repository: {
      issues: {
        totalCount: listed.length,
        pageInfo: { hasNextPage: end < listed.length, endCursor: `c${end}` },
        nodes: listed.slice(start, end).map(nodeOf),
      },
    },
  });
}

export function lookupAnswer(issues: readonly Stored[], query: string): Answer {
  const repository: Record<string, unknown> = {};
  const errors: unknown[] = [];
  for (const [, alias = "", number = ""] of query.matchAll(
    /(i\d+): issue\(number: (\d+)\)/g,
  )) {
    const found = issues.find((issue) => issue.number === Number(number));
    repository[alias] = found === undefined ? null : nodeOf(found);
    if (found === undefined) {
      errors.push({
        type: "NOT_FOUND",
        path: ["repository", alias],
        message: "Could not resolve",
      });
    }
  }
  return answer({ repository }, errors);
}
