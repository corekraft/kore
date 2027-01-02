import { describe, expect, it } from "vitest";
import type { Runner } from "../runtime/index.js";
import { mergeTimeReport, readMergeTimes, type PushedMerge } from "./report.js";

const MINUTE = 60_000;
const PUSHED_AT = Date.parse("2027-01-02T08:00:00Z");
const ROOT = "/repo";
const REPO = "corekraft/kore";

function merged(number: number, minutes: number): PushedMerge {
  return {
    number,
    pushedAt: new Date(PUSHED_AT).toISOString(),
    mergedAt: new Date(PUSHED_AT + minutes * MINUTE).toISOString(),
  };
}

type Answer = { code: number; stdout: string; stderr: string };

function graphqlAnswers(pulls: unknown[]): Runner {
  const answer: Answer = {
    code: 0,
    stdout: JSON.stringify({
      data: { repository: { pullRequests: { nodes: pulls } } },
    }),
    stderr: "",
  };
  return { run: async () => answer };
}

function pullWith(number: number, mergedAt: string, contexts: unknown) {
  const rollup = contexts === null ? null : { contexts };
  return {
    number,
    mergedAt,
    commits: { nodes: [{ commit: { statusCheckRollup: rollup } }] },
  };
}

describe("the merge-time report", () => {
  it("gives the middle of three merges of 2, 4 and 10 minutes as 4 minutes", () => {
    const report = mergeTimeReport(
      [merged(1, 2), merged(2, 4), merged(3, 10)],
      0,
    );
    expect(report.middleMs).toBe(4 * MINUTE);
  });

  it("gives the slowest of 9 in 10 as the ninth of ten merges in time order", () => {
    const merges = Array.from({ length: 10 }, (_, i) => merged(i + 1, i + 1));
    expect(mergeTimeReport(merges, 0).slowestMs).toBe(9 * MINUTE);
  });

  it("gives the middle of an even count as the mean of the two middle merges", () => {
    const merges = [merged(1, 2), merged(2, 4), merged(3, 6), merged(4, 10)];
    expect(mergeTimeReport(merges, 0).middleMs).toBe(5 * MINUTE);
  });

  it("prints no middle and no slowest time when no merge has a push time", () => {
    expect(mergeTimeReport([], 2)).toEqual({
      counted: 0,
      skipped: 2,
      middleMs: null,
      slowestMs: null,
    });
  });
});

const checks = (...nodes: unknown[]) => ({ totalCount: nodes.length, nodes });

describe("reading the merge times of GitHub", () => {
  it("reads the push time as the earliest check start on the last commit", async () => {
    const runner = graphqlAnswers([
      pullWith(7, "2027-01-02T08:30:00Z", {
        totalCount: 3,
        nodes: [
          { __typename: "StatusContext", createdAt: "2027-01-02T08:05:00Z" },
          { __typename: "CheckRun", startedAt: "2027-01-02T08:02:10Z" },
          { __typename: "CheckRun", startedAt: null },
        ],
      }),
    ]);
    expect(await readMergeTimes(runner, ROOT, REPO, 50)).toEqual({
      merges: [
        {
          number: 7,
          pushedAt: "2027-01-02T08:02:10Z",
          mergedAt: "2027-01-02T08:30:00Z",
        },
      ],
      skipped: 0,
    });
  });
});

describe("skipping merged pull requests and asking GitHub", () => {
  it("counts a merged pull request with no check on its last commit as skipped", async () => {
    const runner = graphqlAnswers([
      pullWith(8, "2027-01-02T08:30:00Z", null),
      pullWith(9, "2027-01-02T08:40:00Z", checks()),
    ]);
    expect(await readMergeTimes(runner, ROOT, REPO, 50)).toEqual({
      merges: [],
      skipped: 2,
    });
  });

  it("counts a merged pull request whose checks overflow the read as skipped", async () => {
    const overflow = {
      totalCount: 101,
      nodes: [{ __typename: "CheckRun", startedAt: "2027-01-02T08:01:00Z" }],
    };
    const runner = graphqlAnswers([
      pullWith(10, "2027-01-02T08:30:00Z", overflow),
    ]);
    expect(await readMergeTimes(runner, ROOT, REPO, 50)).toEqual({
      merges: [],
      skipped: 1,
    });
  });

  it("asks GitHub only for merged pull requests, so an open one changes no number", async () => {
    const asked: string[] = [];
    const runner: Runner = {
      run: async (_command, args) => {
        asked.push(...args);
        return {
          code: 0,
          stdout: JSON.stringify({
            data: { repository: { pullRequests: { nodes: [] } } },
          }),
          stderr: "",
        };
      },
    };
    await readMergeTimes(runner, ROOT, REPO, 20);
    expect(asked.join(" ")).toContain("pullRequests(states: MERGED,");
    expect(asked).toContain("first=20");
  });

  it("names the gh error and the fix when GitHub cannot be read", async () => {
    const runner: Runner = {
      run: async () => ({
        code: 1,
        stdout: "",
        stderr: "HTTP 401: Bad credentials",
      }),
    };
    await expect(readMergeTimes(runner, ROOT, REPO, 50)).rejects.toThrow(
      "gh could not read the merged pull requests: HTTP 401: Bad credentials. Check `gh auth status`, then rerun `harness merge-time report`.",
    );
  });

  it("names the fix when gh prints no JSON", async () => {
    const runner: Runner = {
      run: async () => ({ code: 0, stdout: "not json", stderr: "" }),
    };
    await expect(readMergeTimes(runner, ROOT, REPO, 50)).rejects.toThrow(
      "gh could not read the merged pull requests: it printed no JSON. Check `gh auth status`, then rerun `harness merge-time report`.",
    );
  });
});
