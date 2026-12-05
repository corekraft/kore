import { describe, expect, it } from "vitest";
import { GraphReadError, readGraphIssues } from "../src/plan/index.js";
import {
  OPEN,
  REPO,
  github,
  graphql,
  openIssue,
} from "./graph-open-support.js";

describe("readGraphIssues assignees and creation time", () => {
  it("carries each issue's assignee logins and creation time into the graph input", async () => {
    const { runner } = graphql(
      github([
        openIssue(1, {
          assignees: ["junners", "reviewer"],
          createdAt: "2026-11-01T00:00:00Z",
        }),
        openIssue(2, { createdAt: "2026-11-02T00:00:00Z" }),
      ]),
    );
    expect(await readGraphIssues(runner, REPO, OPEN)).toEqual([
      {
        number: 1,
        state: "open",
        labels: [],
        body: "Body of 1",
        blockedBy: [],
        assignees: ["junners", "reviewer"],
        createdAt: "2026-11-01T00:00:00Z",
      },
      {
        number: 2,
        state: "open",
        labels: [],
        body: "Body of 2",
        blockedBy: [],
        assignees: [],
        createdAt: "2026-11-02T00:00:00Z",
      },
    ]);
  });

  it("refuses an issue whose creation time gh does not report, rather than leave it out", async () => {
    const { runner } = graphql(
      github([openIssue(3, { raw: { createdAt: null } })]),
    );
    await expect(readGraphIssues(runner, REPO, OPEN)).rejects.toThrow(
      new GraphReadError(
        "gh returned an unreadable answer for the open issues; rerun the command.",
      ),
    );
  });
});
