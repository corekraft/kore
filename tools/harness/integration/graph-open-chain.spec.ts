import { describe, expect, it } from "vitest";
import { GraphReadError, readGraphIssues } from "../src/plan/index.js";
import {
  OPEN,
  REPO,
  callOf,
  closedIssue,
  connection,
  github,
  graphql,
  listings,
  lookedUp,
  openIssue,
  openPage,
  range,
  reply,
} from "./graph-open-support.js";

const CREATED = "2026-11-01T00:00:00Z";

describe("the open graph read, end to end, pages and follows blockers", () => {
  it("lists every open issue page by page, then reads closed blockers and their blockers, each once", async () => {
    const issues = [
      ...range(1, 150).map((n) => openIssue(n)),
      openIssue(200, { blockedBy: [1000] }),
      closedIssue(1000, { blockedBy: [1001] }),
      closedIssue(1001),
    ];
    const { run, runner } = graphql(github(issues));
    const graph = await readGraphIssues(runner, REPO, OPEN);
    expect(graph.map((issue) => issue.number)).toEqual([
      ...range(1, 150),
      200,
      1000,
      1001,
    ]);
    expect(listings(run).map((call) => call.variables["cursor"])).toEqual([
      undefined,
      "c100",
    ]);
    expect(lookedUp(run)).toEqual([[1000], [1001]]);
  });

  it("looks up at most 50 blockers in one query, and the rest in the next", async () => {
    const issues = [
      ...range(1, 60).map((n) => openIssue(n, { blockedBy: [1000 + n] })),
      ...range(1001, 1060).map((n) => closedIssue(n)),
    ];
    const { run, runner } = graphql(github(issues));
    await readGraphIssues(runner, REPO, OPEN);
    expect(lookedUp(run)).toEqual([range(1001, 1050), range(1051, 1060)]);
  });

  it("gives the graph the fields the REST read gave, with lower-case state", async () => {
    const { runner } = graphql(
      github([
        openIssue(1, {
          labels: ["plan-18"],
          assignees: ["junners"],
          blockedBy: [2],
          createdAt: CREATED,
        }),
        closedIssue(2),
      ]),
    );
    expect(await readGraphIssues(runner, REPO, OPEN)).toEqual([
      {
        number: 1,
        state: "open",
        labels: ["plan-18"],
        body: "Body of 1",
        blockedBy: [2],
        assignees: ["junners"],
        createdAt: CREATED,
      },
      {
        number: 2,
        state: "closed",
        labels: [],
        body: "Body of 2",
        blockedBy: [],
        assignees: [],
        createdAt: CREATED,
      },
    ]);
  });
});

describe("the open graph read, end to end, refuses a partial graph", () => {
  it("refuses an issue with more blocked-by links than it reads, rather than drop one", async () => {
    const { runner } = graphql(
      github([
        openIssue(1, {
          raw: {
            blockedBy: connection(
              range(2, 51).map((number) => ({ number })),
              51,
            ),
          },
        }),
      ]),
    );
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      new GraphReadError(
        "Issue #1 has 51 blocked-by links, and the graph reads at most 50, so it cannot be read whole. Page its blocked-by links in graph-open.ts, then rerun.",
      ),
    );
  });

  it("names a blocker that does not exist, not only the issue that asked for it", async () => {
    const { runner } = graphql(github([openIssue(2, { blockedBy: [77] })]));
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      "Issue #77 was not found in corekraft/kore. Check the issue number and the repository, then read the graph again.",
    );
  });

  it("reports GitHub's own message for a blocker that GitHub refuses, rather than calling it missing", async () => {
    const { runner } = graphql((call) =>
      call.query.includes("issues(states: OPEN")
        ? reply({
            repository: {
              issues: openPage([openIssue(2, { blockedBy: [5] })], undefined),
            },
          })
        : reply({ repository: { i0: null } }, [
            {
              type: "FORBIDDEN",
              path: ["repository", "i0"],
              message: "Resource not accessible by integration",
            },
          ]),
    );
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      "gh could not read the issues that block them: Resource not accessible by integration. Check `gh auth status`, then rerun.",
    );
  });

  it("says the API rate limit is used up when GraphQL answers RATE_LIMITED", async () => {
    const { runner } = graphql(() =>
      reply(null, [
        { type: "RATE_LIMITED", message: "API rate limit already exceeded" },
      ]),
    );
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      "GitHub's API rate limit is used up, so the graph cannot be read yet. Wait for it to reset (`gh api rate_limit` shows when), then rerun.",
    );
  });
});

describe("the open graph read, end to end, is read-only and never falls back", () => {
  it("makes only read GraphQL queries, one call at a time, and no REST call", async () => {
    const issues = [
      ...range(1, 120).map((n) => openIssue(n, { blockedBy: [900 + n] })),
      ...range(901, 1020).map((n) => closedIssue(n)),
    ];
    const { run, runner, maxInFlight } = graphql(github(issues));
    await readGraphIssues(runner, REPO, OPEN);
    expect(maxInFlight()).toBe(1);
    expect(run.mock.calls.length).toBeGreaterThan(2);
    for (const [command, args] of run.mock.calls) {
      expect(command).toBe("gh");
      expect(args.slice(0, 2)).toEqual(["api", "graphql"]);
      expect(args).not.toContain("--method");
      const call = callOf(args);
      expect(call.query.trimStart().startsWith("query")).toBe(true);
      expect(call.query).not.toMatch(/mutation/);
    }
  });

  it("reads again on every call, keeping no cache of the graph", async () => {
    const { run, runner } = graphql(github([openIssue(1)]));
    await readGraphIssues(runner, REPO, OPEN);
    await readGraphIssues(runner, REPO, OPEN);
    expect(listings(run)).toHaveLength(2);
  });

  it("never falls back to REST: after a failed GraphQL call, nothing else is asked", async () => {
    const { run, runner } = graphql(() => ({
      stdout: "",
      stderr: "gh: boom",
      code: 1,
    }));
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      GraphReadError,
    );
    expect(run).toHaveBeenCalledTimes(1);
  });
});
