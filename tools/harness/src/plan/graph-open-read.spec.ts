import { describe, expect, it } from "vitest";
import { readGraphIssues } from "./graph-gh.js";
import {
  OPEN,
  REPO,
  callOf,
  closedIssue,
  github,
  graphql,
  listings,
  openIssue,
  range,
} from "./graph-open-support.js";

describe("readGraphIssues open selection is read-only", () => {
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
});
