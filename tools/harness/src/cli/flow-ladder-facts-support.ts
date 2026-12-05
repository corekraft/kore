import { vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";

export const DONE_AT = "2026-12-01T10:00:00.000Z";
export const MERGE = "1111111111111111111111111111111111111111";

export const ok = (stdout: string): RunResult => ({
  code: 0,
  stdout,
  stderr: "",
});
export const failed = (stderr: string): RunResult => ({
  code: 1,
  stdout: "",
  stderr,
});

const labels = (names: string[]) => ({
  totalCount: names.length,
  nodes: names.map((name) => ({ name })),
});

export const ITEMS: Record<number, Record<string, unknown>> = {
  2278: {
    __typename: "PullRequest",
    state: "MERGED",
    mergedAt: DONE_AT,
    mergeCommit: { oid: MERGE },
    labels: labels(["shape:impl"]),
  },
  2343: {
    __typename: "Issue",
    state: "CLOSED",
    closedAt: DONE_AT,
    labels: labels(["shape:decision"]),
  },
  2400: {
    __typename: "Issue",
    state: "OPEN",
    closedAt: null,
    labels: labels(["shape:decision"]),
  },
  2401: {
    __typename: "PullRequest",
    state: "CLOSED",
    mergedAt: null,
    mergeCommit: null,
    labels: labels(["shape:contract"]),
  },
  2402: {
    __typename: "Issue",
    state: "CLOSED",
    closedAt: DONE_AT,
    labels: labels(["shape:live-proof"]),
  },
};

const ITEM_ALIAS = /i(\d+): issueOrPullRequest\(number: (\d+)\)/g;

export function answerItems(
  args: readonly string[],
  items: Record<number, unknown>,
): RunResult {
  const query = args.find((arg) => arg.startsWith("query=")) ?? "";
  const repository: Record<string, unknown> = {};
  for (const [, index, number] of query.matchAll(ITEM_ALIAS)) {
    repository[`i${index}`] = items[Number(number)] ?? null;
  }
  return ok(JSON.stringify({ data: { repository } }));
}

export function runnerWith(
  answers: Record<string, RunResult>,
  items: Record<number, unknown> = ITEMS,
  calls: string[] = [],
): Runner {
  return {
    run: vi.fn((command: string, args: readonly string[]) => {
      if (command === "gh" && args[0] === "api" && args[1] === "graphql") {
        calls.push("graphql");
        return Promise.resolve(
          answers["gh api graphql"] ?? answerItems(args, items),
        );
      }
      const key = `${command} ${args.join(" ")}`;
      calls.push(key);
      return Promise.resolve(answers[key] ?? failed(`unexpected call ${key}`));
    }),
  } as unknown as Runner;
}
