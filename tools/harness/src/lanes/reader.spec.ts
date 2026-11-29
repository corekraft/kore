import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { LanesError } from "./lanes-error.js";
import { readLanesInput } from "./reader.js";
import { subIssueTotalOf } from "./reader-rows.js";

// The row helpers have their own spec; here the sub-issue helper is a spy that
// behaves as the real one unless a test makes it fail.
vi.mock("./reader-rows.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./reader-rows.js")>();
  return { ...actual, subIssueTotalOf: vi.fn(actual.subIssueTotalOf) };
});

/** A runner that answers each command from a table keyed by its first arguments, and fails any call the table omits. */
function runnerAnswering(answers: Record<string, Partial<RunResult>>) {
  const run = vi.fn<Runner["run"]>((command, args) => {
    const key = [command, ...args].join(" ");
    const hit = Object.entries(answers).find(([prefix]) =>
      key.startsWith(prefix),
    );
    if (hit === undefined) {
      return Promise.reject(new Error(`unexpected call: ${key}`));
    }
    return Promise.resolve({ stdout: "", stderr: "", code: 0, ...hit[1] });
  });
  const runner: Runner = { run };
  return { runner, run };
}

const DB = "/repo/.beads/embeddeddolt";
/** The bd read's key: the database is named on the call, never left for bd to find. */
const BD_LIST = `bd --db ${DB} list`;

const ISSUES = JSON.stringify([
  {
    number: 1,
    title: "open one",
    state: "OPEN",
    labels: [{ name: "plan18-graph" }],
    body: "The ticket.",
    subIssuesSummary: { total: 0 },
  },
  {
    number: 2,
    title: "done",
    state: "CLOSED",
    labels: [],
    body: null,
    subIssuesSummary: { total: 3 },
  },
]);
const PRS = JSON.stringify([
  {
    number: 10,
    title: "a pr",
    state: "OPEN",
    body: "Refs #1",
    labels: [{ name: "reviewed" }],
    mergeStateStatus: "CLEAN",
  },
]);
// bd lists each item's edges on the item itself, as `dependencies`, in the same read.
const BD_ITEMS = JSON.stringify([
  {
    id: "kore-1",
    status: "open",
    priority: 2,
    labels: ["lane-plan18-graph"],
    dependencies: [
      { issue_id: "kore-1", depends_on_id: "kore-9", type: "blocks" },
      { issue_id: "kore-1", depends_on_id: "kore-8", type: "parent-child" },
    ],
  },
]);

const FULL = {
  "gh repo view": {
    stdout: JSON.stringify({ nameWithOwner: "corekraft/kore" }),
  },
  "gh issue list": { stdout: ISSUES },
  "gh pr list": { stdout: PRS },
  "gh api repos/corekraft/kore/issues/1/dependencies/blocked_by": {
    stdout: JSON.stringify([{ number: 2, state: "closed" }]),
  },
  [BD_LIST]: { stdout: BD_ITEMS },
};

describe("reading GitHub and bd into the planner's input", () => {
  it("maps issues, PRs, blocked-by edges, bd items and blocks edges into the planner's shape", async () => {
    const { runner } = runnerAnswering(FULL);
    const input = await readLanesInput(runner, "/repo", DB);
    expect(input).toEqual({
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
    });
  });

  it("reads every state of issues and PRs, so a close can see a merged or closed one", async () => {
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
    const answers: Record<string, Partial<RunResult>> = {
      "gh repo view": FULL["gh repo view"],
      "gh issue list": {
        stdout: JSON.stringify(
          numbers.map((number) => ({
            number,
            title: "open",
            state: "OPEN",
            labels: [],
            body: "",
            subIssuesSummary: { total: 0 },
          })),
        ),
      },
      "gh pr list": { stdout: "[]" },
      [BD_LIST]: { stdout: "[]" },
    };
    for (const number of numbers) {
      answers[
        `gh api repos/corekraft/kore/issues/${number}/dependencies/blocked_by`
      ] = { stdout: JSON.stringify([{ number: 99, state: "open" }]) };
    }
    const input = await readLanesInput(
      runnerAnswering(answers).runner,
      "/repo",
      DB,
    );
    expect(input.issues.map((issue) => issue.blockedBy)).toEqual(
      numbers.map(() => [{ number: 99, state: "OPEN" }]),
    );
  });
});

describe("reading in the checkout, and failing closed", () => {
  it("runs every call in the checkout's root, so gh and bd resolve the repository and database there", async () => {
    const { runner, run } = runnerAnswering(FULL);
    await readLanesInput(runner, "/repo", DB);
    for (const [, , options] of run.mock.calls) {
      expect(options).toEqual({ cwd: "/repo" });
    }
  });

  it("reads no dependency edges when bd holds no items", async () => {
    const { runner, run } = runnerAnswering({
      ...FULL,
      [BD_LIST]: { stdout: "[]" },
    });
    const input = await readLanesInput(runner, "/repo", DB);
    expect(input.bd).toEqual([]);
    expect(run.mock.calls.some(([, args]) => args.includes("dep"))).toBe(false);
  });

  it("names the gh read that failed, with the fix, and reads nothing after it", async () => {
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

  it("names the allowed states and says the reader must be updated when gh reports a state it does not handle", async () => {
    const { runner } = runnerAnswering({
      ...FULL,
      "gh issue list": {
        stdout: JSON.stringify([
          { number: 3, title: "new", state: "MERGED", labels: [] },
        ]),
      },
    });
    await expect(readLanesInput(runner, "/repo", DB)).rejects.toThrow(
      /issue #3 has state "MERGED".*allowed states are OPEN, CLOSED.*The reader must be updated to handle "MERGED"/,
    );
  });

  it("says the reader must be updated, not that a rerun helps, when gh returns an issue with no number", async () => {
    const { runner } = runnerAnswering({
      ...FULL,
      "gh issue list": {
        stdout: JSON.stringify([{ title: "x", state: "OPEN", labels: [] }]),
      },
    });
    const attempt = readLanesInput(runner, "/repo", DB);
    await expect(attempt).rejects.toThrow(
      /gh returned an issue with no number.*the reader must be updated/,
    );
    await expect(attempt).rejects.not.toThrow(/rerun/);
  });
});

describe("reading the fields the selection reads", () => {
  it("passes the sub-issue helper's error through unchanged, so the reader adds no message of its own", async () => {
    const stub = new LanesError("stubbed sub-issue total error");
    vi.mocked(subIssueTotalOf).mockImplementationOnce(() => {
      throw stub;
    });
    const row = { number: 4, title: "x", state: "OPEN", labels: [], body: "" };
    const { runner } = runnerAnswering({
      ...FULL,
      "gh issue list": { stdout: JSON.stringify([row]) },
    });
    await expect(readLanesInput(runner, "/repo", DB)).rejects.toBe(stub);
    expect(subIssueTotalOf).toHaveBeenCalledWith(row, 4);
  });
});

describe("reading bd from the named database", () => {
  it("names the bd database on every bd call, so bd never picks one from the cwd or the environment", async () => {
    const { runner, run } = runnerAnswering(FULL);
    await readLanesInput(runner, "/repo", DB);
    const bdCalls = run.mock.calls.filter(([command]) => command === "bd");
    expect(bdCalls.length).toBeGreaterThan(0);
    for (const [, args] of bdCalls) {
      expect(args.slice(0, 2)).toEqual(["--db", DB]);
    }
  });

  it("names the bd database and the fix when the bd read fails, and reads nothing from GitHub", async () => {
    const { runner, run } = runnerAnswering({
      ...FULL,
      [BD_LIST]: { code: 1, stderr: "database locked" },
    });
    const attempt = readLanesInput(runner, "/repo", DB);
    await expect(attempt).rejects.toBeInstanceOf(LanesError);
    await expect(attempt).rejects.toThrow(
      /bd list failed in bd database \/repo\/\.beads\/embeddeddolt: database locked/,
    );
    expect(run.mock.calls.some(([command]) => command === "gh")).toBe(false);
  });

  it("refuses an unreadable bd list rather than treating bd as empty, which would create every item again", async () => {
    const { runner } = runnerAnswering({
      ...FULL,
      [BD_LIST]: { stdout: "not json" },
    });
    await expect(readLanesInput(runner, "/repo", DB)).rejects.toThrow(
      /bd list returned unreadable output/,
    );
  });

  it("refuses a bd item with no id, since skipping it would let sync create a duplicate", async () => {
    const { runner } = runnerAnswering({
      ...FULL,
      [BD_LIST]: { stdout: JSON.stringify([{ status: "open" }]) },
    });
    await expect(readLanesInput(runner, "/repo", DB)).rejects.toThrow(
      /bd list returned an item with no id from bd database \/repo\/\.beads\/embeddeddolt.*bd doctor/,
    );
  });
});
