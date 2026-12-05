import { vi } from "vitest";
import type { Runner, RunResult } from "../src/runtime/index.js";

export const REPO = "corekraft/kore";
export const OPEN = { kind: "open" } as const;
export const CREATED = "2026-11-01T00:00:00Z";
const PAGE = 100;

export interface Stored {
  readonly number: number;
  readonly state: "OPEN" | "CLOSED";
  readonly body?: string;
  readonly labels?: readonly string[];
  readonly assignees?: readonly string[];
  readonly blockedBy?: readonly number[];
  readonly createdAt?: string;
  readonly raw?: Record<string, unknown>;
}

export interface Call {
  readonly query: string;
  readonly variables: Readonly<Record<string, string>>;
}

type Fields = Omit<Stored, "number" | "state">;

export const openIssue = (number: number, fields: Fields = {}): Stored => ({
  number,
  state: "OPEN",
  ...fields,
});

export const closedIssue = (number: number, fields: Fields = {}): Stored => ({
  number,
  state: "CLOSED",
  ...fields,
});

export const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

export const connection = (nodes: unknown[], totalCount = nodes.length) => ({
  totalCount,
  nodes,
});

export const nodeOf = (issue: Stored) => ({
  number: issue.number,
  state: issue.state,
  body: issue.body ?? `Body of ${issue.number}`,
  createdAt: issue.createdAt ?? CREATED,
  labels: connection((issue.labels ?? []).map((name) => ({ name }))),
  assignees: connection((issue.assignees ?? []).map((login) => ({ login }))),
  blockedBy: connection((issue.blockedBy ?? []).map((number) => ({ number }))),
  ...issue.raw,
});

export const reply = (data: unknown, errors: unknown[] = []): RunResult => ({
  stdout: JSON.stringify(errors.length > 0 ? { data, errors } : { data }),
  stderr: errors.length > 0 ? "gh: GraphQL error (HTTP 200)" : "",
  code: errors.length > 0 ? 1 : 0,
});

export function openPage(
  issues: readonly Stored[],
  cursor: string | undefined,
) {
  const listed = issues.filter((issue) => issue.state === "OPEN");
  const start = cursor === undefined ? 0 : Number(cursor.slice(1));
  const end = start + PAGE;
  return {
    totalCount: listed.length,
    pageInfo: { hasNextPage: end < listed.length, endCursor: `c${end}` },
    nodes: listed.slice(start, end).map(nodeOf),
  };
}

function lookup(issues: readonly Stored[], query: string): RunResult {
  const repository: Record<string, unknown> = {};
  const errors: unknown[] = [];
  for (const [, alias = "", number = ""] of query.matchAll(
    /(i\d+): issue\(number: (\d+)\)/g,
  )) {
    const found = issues.find((issue) => issue.number === Number(number));
    if (found === undefined) {
      repository[alias] = null;
      errors.push({
        type: "NOT_FOUND",
        path: ["repository", alias],
        message: "Could not resolve to an Issue",
      });
    } else {
      repository[alias] = nodeOf(found);
    }
  }
  return reply({ repository }, errors);
}

export function github(issues: readonly Stored[]) {
  return (call: Call): RunResult => {
    if (call.query.includes("issues(states: OPEN")) {
      return reply({
        repository: { issues: openPage(issues, call.variables["cursor"]) },
      });
    }
    return lookup(issues, call.query);
  };
}

export function callOf(args: readonly string[]): Call {
  const variables: Record<string, string> = {};
  for (let i = 2; i + 1 < args.length; i += 2) {
    const [key = "", ...value] = (args[i + 1] ?? "").split("=");
    variables[key] = value.join("=");
  }
  const { query = "", ...rest } = variables;
  return { query, variables: rest };
}

export function graphql(answer: (call: Call) => RunResult) {
  let inFlight = 0;
  let maxInFlight = 0;
  const run = vi.fn<Runner["run"]>(async (_command, args) => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await Promise.resolve();
    inFlight -= 1;
    return answer(callOf(args));
  });
  return {
    run,
    runner: { run } as Runner,
    maxInFlight: () => maxInFlight,
  };
}

export type Run = ReturnType<typeof graphql>["run"];

export const calls = (run: Run) =>
  run.mock.calls.map(([, args]) => callOf(args));

export const listings = (run: Run) =>
  calls(run).filter((call) => call.query.includes("issues(states: OPEN"));

export const lookedUp = (run: Run) =>
  calls(run)
    .filter((call) => !call.query.includes("issues(states: OPEN"))
    .map((call) =>
      [...call.query.matchAll(/i\d+: issue\(number: (\d+)\)/g)].map(
        ([, number = ""]) => Number(number),
      ),
    );
