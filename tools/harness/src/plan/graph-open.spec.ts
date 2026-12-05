import { describe, expect, it } from "vitest";
import { readGraphIssues } from "./graph-gh.js";
import {
  CREATED,
  OPEN,
  REPO,
  closedIssue,
  github,
  graphql,
  listings,
  lookedUp,
  openIssue,
  range,
} from "./graph-open-support.js";

describe("readGraphIssues open selection pages GraphQL", () => {
  it("lists every open issue page by page, following each cursor until GitHub has no next page", async () => {
    const { run, runner } = graphql(
      github(range(1, 250).map((n) => openIssue(n))),
    );
    const graph = await readGraphIssues(runner, REPO, OPEN);
    expect(graph.map((issue) => issue.number)).toEqual(range(1, 250));
    expect(listings(run).map((call) => call.variables["cursor"])).toEqual([
      undefined,
      "c100",
      "c200",
    ]);
  });

  it("gives the graph the fields the REST read gave: lower-case state, labels, body, assignees, creation time and blockers", async () => {
    const { runner } = graphql(
      github([
        openIssue(1, {
          labels: ["plan-18"],
          assignees: ["junners", "reviewer"],
          blockedBy: [2],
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
        assignees: ["junners", "reviewer"],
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

describe("readGraphIssues open selection blocked-by closure", () => {
  it("reads a closed blocker outside the open list, then the blockers of that blocker, each once", async () => {
    const { run, runner } = graphql(
      github([
        openIssue(2, { blockedBy: [1] }),
        closedIssue(1, { blockedBy: [7] }),
        closedIssue(7),
      ]),
    );
    const graph = await readGraphIssues(runner, REPO, OPEN);
    expect(
      graph.map((issue) => [issue.number, issue.state, issue.blockedBy]),
    ).toEqual([
      [2, "open", [1]],
      [1, "closed", [7]],
      [7, "closed", []],
    ]);
    expect(lookedUp(run)).toEqual([[1], [7]]);
  });

  it("never looks up an open issue that the list already read", async () => {
    const { run, runner } = graphql(
      github([openIssue(1), openIssue(2, { blockedBy: [1] })]),
    );
    await readGraphIssues(runner, REPO, OPEN);
    expect(lookedUp(run)).toEqual([]);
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
});
