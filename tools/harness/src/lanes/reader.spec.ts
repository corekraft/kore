import { beforeEach, describe, expect, it, vi } from "vitest";
import { LanesError } from "./lanes-error.js";
import { readLanesInput } from "./reader.js";
import {
  enumOf,
  numberOf,
  rowsOf,
  subIssueTotalOf,
  type Row,
} from "./reader-rows.js";
import {
  BD_LIST,
  DB,
  FULL,
  FULL_ROWS,
  answerRowsFrom,
  runnerAnswering,
  type RowsByRead,
} from "./reader-support.js";

// The row helpers are stubs: each test sets what they return. Their own spec,
// reader-rows.spec.ts, holds the parsing and its messages.
vi.mock("./reader-rows.js", () => ({
  rowsOf: vi.fn(),
  rowsIn: vi.fn(),
  enumOf: vi.fn(),
  numberOf: vi.fn(),
  labelNames: vi.fn(),
  fieldOf: vi.fn(),
  subIssueTotalOf: vi.fn(),
}));

beforeEach(() => {
  answerRowsFrom({});
});

/** The planner input the full read maps to: one open issue with a closed blocker, one closed issue, one PR and one bd item. */
const MAPPED = {
  issues: [
    {
      number: 1,
      title: "open one",
      state: "OPEN",
      labels: ["plan18-graph"],
      body: "The ticket.",
      subIssues: 0,
      blockedBy: [{ number: 2, state: "CLOSED" }],
    },
    {
      number: 2,
      title: "done",
      state: "CLOSED",
      labels: [],
      body: "",
      subIssues: 3,
      blockedBy: [],
    },
  ],
  prs: [
    {
      number: 10,
      title: "a pr",
      state: "OPEN",
      body: "Refs #1",
      labels: ["reviewed"],
      mergeState: "CLEAN",
    },
  ],
  bd: [
    {
      id: "kore-1",
      status: "open",
      priority: 2,
      labels: ["lane-plan18-graph"],
      dependsOn: ["kore-9"],
    },
  ],
};

describe("reading GitHub and bd into the planner's input", () => {
  it("maps issues, PRs, blocked-by edges, bd items and blocks edges into the planner's shape", async () => {
    answerRowsFrom(FULL_ROWS);
    const { runner } = runnerAnswering(FULL);
    expect(await readLanesInput(runner, "/repo", DB)).toEqual(MAPPED);
  });

  it("reads every state of issues and PRs, so a close can see a merged or closed one", async () => {
    answerRowsFrom(FULL_ROWS);
    const { runner, run } = runnerAnswering(FULL);
    await readLanesInput(runner, "/repo", DB);
    const calls = run.mock.calls.map(([, args]) => args.join(" "));
    expect(calls).toContain(
      "issue list --state all --limit 5000 --json number,title,state,labels,body,subIssuesSummary",
    );
    expect(calls).toContain(
      "pr list --state all --limit 5000 --json number,title,state,body,labels,mergeStateStatus",
    );
  });

  it("asks GitHub for blockers of open issues only, since a closed issue never adds an edge", async () => {
    answerRowsFrom(FULL_ROWS);
    const { runner, run } = runnerAnswering(FULL);
    await readLanesInput(runner, "/repo", DB);
    const endpoints = run.mock.calls
      .map(([, args]) => args.join(" "))
      .filter((line) => line.includes("blocked_by"));
    expect(endpoints).toEqual([
      "api repos/corekraft/kore/issues/1/dependencies/blocked_by",
    ]);
  });
});

describe("reading many open issues", () => {
  it("reads the blockers of every open issue, past the first batch of reads", async () => {
    const numbers = Array.from({ length: 10 }, (_, i) => i + 1);
    const byRead: RowsByRead = {
      "gh issue list": numbers.map((number) => ({
        number,
        title: "open",
        state: "OPEN",
        labels: [],
        body: "",
        subIssuesSummary: { total: 0 },
      })),
    };
    const answers: Parameters<typeof runnerAnswering>[0] = {
      "gh repo view": FULL["gh repo view"],
      "gh issue list": {},
      "gh pr list": {},
      [BD_LIST]: {},
    };
    for (const number of numbers) {
      byRead[`gh api blocked_by of #${number}`] = [
        { number: 99, state: "open" },
      ];
      answers[
        `gh api repos/corekraft/kore/issues/${number}/dependencies/blocked_by`
      ] = {};
    }
    answerRowsFrom(byRead);
    const { runner } = runnerAnswering(answers);
    const input = await readLanesInput(runner, "/repo", DB);
    expect(input.issues.map((issue) => issue.blockedBy)).toEqual(
      numbers.map(() => [{ number: 99, state: "OPEN" }]),
    );
  });
});

describe("reading in the checkout, and failing closed", () => {
  it("runs every call in the checkout's root, so gh and bd resolve the repository and database there", async () => {
    answerRowsFrom(FULL_ROWS);
    const { runner, run } = runnerAnswering(FULL);
    await readLanesInput(runner, "/repo", DB);
    for (const [, , options] of run.mock.calls) {
      expect(options).toEqual({ cwd: "/repo" });
    }
  });

  it("reads no dependency edges when bd holds no items", async () => {
    answerRowsFrom({ ...FULL_ROWS, "bd list": [] });
    const { runner, run } = runnerAnswering(FULL);
    const input = await readLanesInput(runner, "/repo", DB);
    expect(input.bd).toEqual([]);
    expect(run.mock.calls.some(([, args]) => args.includes("dep"))).toBe(false);
  });

  it("names the gh read that failed, with the fix, and reads nothing after it", async () => {
    answerRowsFrom(FULL_ROWS);
    const { runner, run } = runnerAnswering({
      ...FULL,
      "gh issue list": { code: 1, stderr: "HTTP 401" },
    });
    const attempt = readLanesInput(runner, "/repo", DB);
    await expect(attempt).rejects.toBeInstanceOf(LanesError);
    await expect(attempt).rejects.toThrow(
      /gh issue list failed: HTTP 401.*gh auth status/,
    );
    // Nothing runs after the failed issue list: no pr list, no blocked_by read.
    const lines = run.mock.calls.map(([, args]) => args.join(" "));
    const failed = lines.findIndex((line) => line.startsWith("issue list"));
    expect(failed).toBeGreaterThanOrEqual(0);
    expect(lines.slice(failed + 1)).toEqual([]);
  });

  it("passes the state helper's error through unchanged when gh reports a state it does not handle", async () => {
    const stub = new LanesError("stubbed state error");
    answerRowsFrom({
      ...FULL_ROWS,
      "gh issue list": [
        { number: 3, title: "new", state: "MERGED", labels: [] },
      ],
    });
    vi.mocked(enumOf).mockImplementation(() => {
      throw stub;
    });
    const { runner } = runnerAnswering(FULL);
    await expect(readLanesInput(runner, "/repo", DB)).rejects.toBe(stub);
    expect(enumOf).toHaveBeenCalledWith(
      "MERGED",
      ["OPEN", "CLOSED"],
      "issue #3",
    );
  });

  it("passes the number helper's error through unchanged when gh returns an issue with no number", async () => {
    const stub = new LanesError("stubbed number error");
    answerRowsFrom({
      ...FULL_ROWS,
      "gh issue list": [{ title: "x", state: "OPEN", labels: [] }],
    });
    vi.mocked(numberOf).mockImplementation(() => {
      throw stub;
    });
    const { runner } = runnerAnswering(FULL);
    await expect(readLanesInput(runner, "/repo", DB)).rejects.toBe(stub);
  });
});

describe("reading the fields the selection reads", () => {
  it("passes the sub-issue helper's error through unchanged, so the reader adds no message of its own", async () => {
    const stub = new LanesError("stubbed sub-issue total error");
    const row: Row = {
      number: 4,
      title: "x",
      state: "OPEN",
      labels: [],
      body: "",
    };
    answerRowsFrom({ ...FULL_ROWS, "gh issue list": [row] });
    vi.mocked(subIssueTotalOf).mockImplementation(() => {
      throw stub;
    });
    const { runner } = runnerAnswering(FULL);
    await expect(readLanesInput(runner, "/repo", DB)).rejects.toBe(stub);
    expect(subIssueTotalOf).toHaveBeenCalledWith(row, 4);
  });

  it("passes the list helper's error through unchanged when the issue list is unreadable", async () => {
    const stub = new LanesError("stubbed issue list error");
    vi.mocked(rowsOf).mockImplementation((_output, what) => {
      if (what === "gh issue list") {
        throw stub;
      }
      return [];
    });
    const { runner } = runnerAnswering(FULL);
    await expect(readLanesInput(runner, "/repo", DB)).rejects.toBe(stub);
  });
});
