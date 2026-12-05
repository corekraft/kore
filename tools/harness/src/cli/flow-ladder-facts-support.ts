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

export function itemsRepository(
  selection: string,
  items: Record<number, unknown> = ITEMS,
): Record<string, unknown> {
  const repository: Record<string, unknown> = {};
  for (const [, index, number] of selection.matchAll(ITEM_ALIAS)) {
    repository[`i${index}`] = items[Number(number)] ?? null;
  }
  return repository;
}

export function runnerWith(answers: Record<string, RunResult>): Runner {
  return {
    run: vi.fn((command: string, args: readonly string[]) => {
      const key = `${command} ${args.join(" ")}`;
      return Promise.resolve(answers[key] ?? failed(`unexpected call ${key}`));
    }),
  } as unknown as Runner;
}
