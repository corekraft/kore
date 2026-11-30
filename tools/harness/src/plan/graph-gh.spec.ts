import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { GraphReadError, readGraphIssues } from "./graph-gh.js";

const REPO = "corekraft/kore";
const BASE = `repos/${REPO}`;
const PAGE = "per_page=100&page=";

const issueEndpoint = (number: number) => `${BASE}/issues/${number}`;
const subIssuesEndpoint = (parent: number, page = 1) =>
  `${BASE}/issues/${parent}/sub_issues?${PAGE}${page}`;
const blockedByEndpoint = (number: number, page = 1) =>
  `${BASE}/issues/${number}/dependencies/blocked_by?${PAGE}${page}`;
const openEndpoint = (page = 1) => `${BASE}/issues?state=open&${PAGE}${page}`;
const labelEndpoint = (name: string, page = 1) =>
  `${BASE}/issues?state=open&labels=${encodeURIComponent(name)}&${PAGE}${page}`;

const ok = (value: unknown): RunResult => ({
  stdout: JSON.stringify(value),
  stderr: "",
  code: 0,
});
const failed = (stderr: string): RunResult => ({ stdout: "", stderr, code: 1 });
const NOT_FOUND = failed("gh: Not Found (HTTP 404)");

const label = (name: string) => ({ name });
const rest = (number: number, overrides: Record<string, unknown> = {}) => ({
  number,
  state: "open",
  title: `Ticket ${number}`,
  body: `Body of ${number}`,
  labels: [],
  ...overrides,
});
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * A fake gh that answers each endpoint from the table and fails the spec on any
 * endpoint it does not know. A blocked-by endpoint it does not know has no blockers.
 */
function fakeGh(answers: Record<string, RunResult>) {
  const run = vi.fn<Runner["run"]>((_command, args) => {
    const endpoint = args[3] ?? "";
    const answer = answers[endpoint];
    if (answer !== undefined) {
      return Promise.resolve(answer);
    }
    if (endpoint.includes("/dependencies/blocked_by")) {
      return Promise.resolve(ok([]));
    }
    throw new Error(`the reader asked for an unanswered endpoint: ${endpoint}`);
  });
  return { run, runner: { run } as Runner };
}

describe("readGraphIssues feature", () => {
  it("reads the parent, its sub-issues and each issue's blocked-by links, as the graph input", async () => {
    const { runner } = fakeGh({
      [issueEndpoint(10)]: ok(rest(10, { labels: [label("plan-18")] })),
      [subIssuesEndpoint(10)]: ok([
        rest(11, { labels: [label("shape:impl")] }),
        rest(12, { state: "closed" }),
      ]),
      [blockedByEndpoint(10)]: ok([]),
      [blockedByEndpoint(11)]: ok([rest(10)]),
      [blockedByEndpoint(12)]: ok([rest(11)]),
    });
    expect(
      await readGraphIssues(runner, REPO, { kind: "feature", parent: 10 }),
    ).toEqual([
      {
        number: 10,
        state: "open",
        labels: ["plan-18"],
        body: "Body of 10",
        blockedBy: [],
      },
      {
        number: 11,
        state: "open",
        labels: ["shape:impl"],
        body: "Body of 11",
        blockedBy: [10],
      },
      {
        number: 12,
        state: "closed",
        labels: [],
        body: "Body of 12",
        blockedBy: [11],
      },
    ]);
  });

  it("reads a parent with no sub-issues as a graph of one issue", async () => {
    const { runner } = fakeGh({
      [issueEndpoint(10)]: ok(rest(10)),
      [subIssuesEndpoint(10)]: ok([]),
      [blockedByEndpoint(10)]: ok([]),
    });
    expect(
      await readGraphIssues(runner, REPO, { kind: "feature", parent: 10 }),
    ).toEqual([
      {
        number: 10,
        state: "open",
        labels: [],
        body: "Body of 10",
        blockedBy: [],
      },
    ]);
  });
});

describe("readGraphIssues label and whole graph", () => {
  it("lists the open issues with the label, URL-encoding its name, and leaves out pull requests", async () => {
    const { runner } = fakeGh({
      [labelEndpoint("shape:impl")]: ok([
        rest(1),
        { ...rest(2), pull_request: { url: "https://example.com/pulls/2" } },
        rest(3, { body: null }),
      ]),
    });
    expect(
      await readGraphIssues(runner, REPO, {
        kind: "label",
        label: "shape:impl",
      }),
    ).toEqual([
      {
        number: 1,
        state: "open",
        labels: [],
        body: "Body of 1",
        blockedBy: [],
      },
      { number: 3, state: "open", labels: [], body: "", blockedBy: [] },
    ]);
  });

  it("lists every open issue, page by page, and stops at the first short page", async () => {
    const first = range(1, 100).map((n) => rest(n));
    const { run, runner } = fakeGh({
      [openEndpoint(1)]: ok(first),
      [openEndpoint(2)]: ok([rest(101)]),
    });
    const issues = await readGraphIssues(runner, REPO, { kind: "open" });
    expect(issues.map((issue) => issue.number)).toEqual(range(1, 101));
    const listed = run.mock.calls
      .map(([, args]) => args[3])
      .filter((endpoint) => endpoint?.startsWith(`${BASE}/issues?`));
    expect(listed).toEqual([openEndpoint(1), openEndpoint(2)]);
  });

  it("follows a full page of blocked-by links to the next page", async () => {
    const blockers = range(2, 101);
    const { runner } = fakeGh({
      [labelEndpoint("plan18-graph")]: ok([rest(1)]),
      [blockedByEndpoint(1, 1)]: ok(blockers.map((n) => rest(n))),
      [blockedByEndpoint(1, 2)]: ok([rest(102)]),
      ...Object.fromEntries(
        range(2, 102).map((n) => [issueEndpoint(n), ok(rest(n))]),
      ),
    });
    const issues = await readGraphIssues(runner, REPO, {
      kind: "label",
      label: "plan18-graph",
    });
    expect(issues.map((issue) => issue.number)).toEqual(range(1, 102));
    expect(issues[0]?.blockedBy).toEqual(range(2, 102));
  });
});

describe("readGraphIssues blocked-by closure", () => {
  it("reads a blocker outside the selection, open or closed, with its own blocked-by links", async () => {
    const { runner } = fakeGh({
      [labelEndpoint("plan18-graph")]: ok([rest(2)]),
      [blockedByEndpoint(2)]: ok([rest(1)]),
      [issueEndpoint(1)]: ok(rest(1, { state: "closed" })),
      [blockedByEndpoint(1)]: ok([rest(7)]),
      [issueEndpoint(7)]: ok(rest(7)),
    });
    expect(
      await readGraphIssues(runner, REPO, {
        kind: "label",
        label: "plan18-graph",
      }),
    ).toEqual([
      {
        number: 2,
        state: "open",
        labels: [],
        body: "Body of 2",
        blockedBy: [1],
      },
      {
        number: 1,
        state: "closed",
        labels: [],
        body: "Body of 1",
        blockedBy: [7],
      },
      {
        number: 7,
        state: "open",
        labels: [],
        body: "Body of 7",
        blockedBy: [],
      },
    ]);
  });

  it("reads an issue that is both selected and a blocker once, and never fetches it again", async () => {
    const { run, runner } = fakeGh({
      [labelEndpoint("plan18-graph")]: ok([rest(1), rest(2)]),
      [blockedByEndpoint(1)]: ok([]),
      [blockedByEndpoint(2)]: ok([rest(1)]),
    });
    await readGraphIssues(runner, REPO, {
      kind: "label",
      label: "plan18-graph",
    });
    expect(run.mock.calls.map(([, args]) => args[3])).toEqual([
      labelEndpoint("plan18-graph"),
      blockedByEndpoint(1),
      blockedByEndpoint(2),
    ]);
  });
});

describe("readGraphIssues errors", () => {
  it("names a missing issue by number and says how to fix it", async () => {
    const { runner } = fakeGh({ [issueEndpoint(99)]: NOT_FOUND });
    await expect(
      readGraphIssues(runner, REPO, { kind: "feature", parent: 99 }),
    ).rejects.toThrow(
      new GraphReadError(
        "Issue #99 was not found in corekraft/kore. Check the issue number and the repository, then read the graph again.",
      ),
    );
  });

  it("names a blocker that is missing, not only the issue that asked for it", async () => {
    const { runner } = fakeGh({
      [labelEndpoint("plan18-graph")]: ok([rest(2)]),
      [blockedByEndpoint(2)]: ok([rest(77)]),
      [issueEndpoint(77)]: NOT_FOUND,
    });
    await expect(
      readGraphIssues(runner, REPO, { kind: "label", label: "plan18-graph" }),
    ).rejects.toThrow(
      "Issue #77 was not found in corekraft/kore. Check the issue number and the repository, then read the graph again.",
    );
  });

  it("says the API rate limit is used up, and how to wait it out", async () => {
    const { runner } = fakeGh({
      [openEndpoint(1)]: failed(
        "gh: API rate limit exceeded for user ID 1. (HTTP 403)",
      ),
    });
    await expect(
      readGraphIssues(runner, REPO, { kind: "open" }),
    ).rejects.toThrow(
      "GitHub's API rate limit is used up, so the graph cannot be read yet. Wait for it to reset (`gh api rate_limit` shows when), then rerun.",
    );
  });

  it("carries gh's own message for any other failure, with the fix", async () => {
    const { runner } = fakeGh({
      [labelEndpoint("shape:impl")]: failed(
        "gh: Could not resolve to a Repository\n",
      ),
    });
    await expect(
      readGraphIssues(runner, REPO, { kind: "label", label: "shape:impl" }),
    ).rejects.toThrow(
      "gh could not read the issues labelled shape:impl: gh: Could not resolve to a Repository. Check `gh auth status`, then rerun.",
    );
  });

  it("refuses an answer that is not the JSON the graph needs", async () => {
    const { runner } = fakeGh({
      [issueEndpoint(5)]: { stdout: "<html>", stderr: "", code: 0 },
    });
    await expect(
      readGraphIssues(runner, REPO, { kind: "feature", parent: 5 }),
    ).rejects.toThrow(
      "gh returned an unreadable answer for issue #5; rerun the command.",
    );
  });

  it("is a GraphReadError for the expected failures, so the caller can tell them apart", async () => {
    const { runner } = fakeGh({ [issueEndpoint(99)]: NOT_FOUND });
    const failure = await readGraphIssues(runner, REPO, {
      kind: "feature",
      parent: 99,
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(GraphReadError);
  });
});

describe("readGraphIssues is read-only", () => {
  it("makes only GET reads of GitHub, never a write", async () => {
    const { run, runner } = fakeGh({
      [issueEndpoint(10)]: ok(rest(10)),
      [subIssuesEndpoint(10)]: ok([rest(11)]),
      [blockedByEndpoint(10)]: ok([]),
      [blockedByEndpoint(11)]: ok([rest(10)]),
    });
    await readGraphIssues(runner, REPO, { kind: "feature", parent: 10 });
    expect(run.mock.calls.length).toBe(4);
    for (const [command, args] of run.mock.calls) {
      expect(command).toBe("gh");
      expect(args.slice(0, 3)).toEqual(["api", "--method", "GET"]);
      expect(args).toHaveLength(4);
    }
  });
});
