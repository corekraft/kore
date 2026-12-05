import { describe, expect, it } from "vitest";
import { GraphReadError, readGraphIssues } from "./graph-gh.js";
import {
  OPEN,
  REPO,
  connection,
  github,
  graphql,
  listings,
  openIssue,
  openPage,
  range,
  reply,
} from "./graph-open-support.js";

const RATE_LIMIT =
  "GitHub's API rate limit is used up, so the graph cannot be read yet. Wait for it to reset (`gh api rate_limit` shows when), then rerun.";
const UNREADABLE =
  "gh returned an unreadable answer for the open issues; rerun the command.";

describe("readGraphIssues open selection refuses a partial graph", () => {
  it("refuses an issue with more blocked-by links than the read covers, rather than drop one", async () => {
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

  it("refuses an issue with more labels or assignees than the read covers", async () => {
    const withLabels = graphql(
      github([
        openIssue(3, { raw: { labels: connection([{ name: "a" }], 51) } }),
      ]),
    );
    await expect(
      readGraphIssues(withLabels.runner, REPO, OPEN),
    ).rejects.toThrow(
      "Issue #3 has 51 labels, and the graph reads at most 50, so it cannot be read whole. Page its labels in graph-open.ts, then rerun.",
    );
    const withAssignees = graphql(
      github([
        openIssue(4, { raw: { assignees: connection([{ login: "a" }], 11) } }),
      ]),
    );
    await expect(
      readGraphIssues(withAssignees.runner, REPO, OPEN),
    ).rejects.toThrow(
      "Issue #4 has 11 assignees, and the graph reads at most 10, so it cannot be read whole. Page its assignees in graph-open.ts, then rerun.",
    );
  });

  it("names a blocker that does not exist, not only the issue that asked for it", async () => {
    const { runner } = graphql(github([openIssue(2, { blockedBy: [77] })]));
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      "Issue #77 was not found in corekraft/kore. Check the issue number and the repository, then read the graph again.",
    );
  });
});

describe("readGraphIssues open selection refuses an unreadable page", () => {
  it("refuses a next page with no cursor to read it with", async () => {
    const issues = range(1, 150).map((n) => openIssue(n));
    const { runner } = graphql((call) => {
      if (call.variables["cursor"] === undefined) {
        const page = openPage(issues, undefined);
        return reply({
          repository: {
            issues: {
              ...page,
              pageInfo: { hasNextPage: true, endCursor: null },
            },
          },
        });
      }
      return reply({
        repository: { issues: openPage(issues, call.variables["cursor"]) },
      });
    });
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      UNREADABLE,
    );
  });

  it("refuses a cursor that does not advance, rather than read the same page forever", async () => {
    const first = openPage(
      range(1, 150).map((n) => openIssue(n)),
      undefined,
    );
    const { run, runner } = graphql(() =>
      reply({
        repository: {
          issues: {
            totalCount: 150,
            pageInfo: { hasNextPage: true, endCursor: "c100" },
            nodes: first.nodes,
          },
        },
      }),
    );
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      UNREADABLE,
    );
    expect(listings(run)).toHaveLength(2);
  });
});

describe("readGraphIssues open selection reports each failure", () => {
  it("says the API rate limit is used up when gh reports it on the exit code", async () => {
    const { runner } = graphql(() => ({
      stdout: "",
      stderr: "gh: API rate limit exceeded for user ID 1. (HTTP 403)",
      code: 1,
    }));
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      RATE_LIMIT,
    );
  });

  it("says the API rate limit is used up when GraphQL answers RATE_LIMITED", async () => {
    const { runner } = graphql(() =>
      reply(null, [
        { type: "RATE_LIMITED", message: "API rate limit already exceeded" },
      ]),
    );
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      RATE_LIMIT,
    );
  });

  it("carries gh's own message for any other GraphQL error, with the fix", async () => {
    const { runner } = graphql(() =>
      reply(null, [{ type: "INTERNAL", message: "Something broke" }]),
    );
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      "gh could not read the open issues: Something broke. Check `gh auth status`, then rerun.",
    );
  });

  it("carries gh's stderr when the call fails with no GraphQL answer", async () => {
    const { runner } = graphql(() => ({
      stdout: "",
      stderr: "gh: Could not resolve to a Repository\n",
      code: 1,
    }));
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      "gh could not read the open issues: gh: Could not resolve to a Repository. Check `gh auth status`, then rerun.",
    );
  });

  it("refuses an answer that is not JSON, and one with no repository in it", async () => {
    const notJson = graphql(() => ({ stdout: "<html>", stderr: "", code: 0 }));
    await expect(readGraphIssues(notJson.runner, REPO, OPEN)).rejects.toThrow(
      UNREADABLE,
    );
    const noRepository = graphql(() => reply({ viewer: null }));
    await expect(
      readGraphIssues(noRepository.runner, REPO, OPEN),
    ).rejects.toThrow(UNREADABLE);
  });

  it("is a GraphReadError for the expected failures, so the caller can tell them apart", async () => {
    const { runner } = graphql(github([openIssue(2, { blockedBy: [77] })]));
    const failure = await readGraphIssues(runner, REPO, OPEN).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(GraphReadError);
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
    expect(run.mock.calls[0]?.[1].slice(0, 2)).toEqual(["api", "graphql"]);
  });
});
