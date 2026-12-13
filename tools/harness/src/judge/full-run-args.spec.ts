import { describe, expect, it } from "vitest";
import {
  dispatchedMainRunListArgs,
  FULL_JOB,
  FULL_WORKFLOW,
  fullRunListArgs,
  ghCause,
  rerun,
  typed,
  viewArgs,
} from "./full-run-args.js";

describe("dispatchedMainRunListArgs lists the full.yml dispatch runs on main", () => {
  it("asks for up to 100 dispatch runs on main with their id, head, status and conclusion", () => {
    expect(dispatchedMainRunListArgs("corekraft/kore")).toEqual([
      "run",
      "list",
      "--repo",
      "corekraft/kore",
      "--workflow",
      "full.yml",
      "--branch",
      "main",
      "--event",
      "workflow_dispatch",
      "--limit",
      "100",
      "--json",
      "databaseId,headSha,status,conclusion",
    ]);
  });
});

describe("fullRunListArgs lists the full.yml dispatch runs of a repository", () => {
  it("asks for up to 100 dispatch runs with their id, head, status and url", () => {
    expect(fullRunListArgs("corekraft/kore")).toEqual([
      "run",
      "list",
      "--repo",
      "corekraft/kore",
      "--workflow",
      "full.yml",
      "--event",
      "workflow_dispatch",
      "--limit",
      "100",
      "--json",
      "databaseId,headSha,status,url",
    ]);
  });

  it("names the full workflow file and the full job the suites run in", () => {
    expect(FULL_WORKFLOW).toBe("full.yml");
    expect(FULL_JOB).toBe("full");
  });
});

describe("viewArgs reads one full run's status, jobs and url", () => {
  it("names the run by id and asks for its status, jobs and url", () => {
    expect(viewArgs("corekraft/kore", 777)).toEqual([
      "run",
      "view",
      "777",
      "--repo",
      "corekraft/kore",
      "--json",
      "status,jobs,url",
    ]);
  });
});

describe("ghCause names the error gh printed", () => {
  it("reads the stderr of gh without its surrounding space", () => {
    expect(ghCause("  HTTP 500  \n")).toBe("HTTP 500");
  });

  it("says that gh printed no error text when stderr is empty", () => {
    expect(ghCause("  \n")).toBe("gh printed no error text");
  });
});

describe("typed and rerun name the command and the next step", () => {
  it("shows an argument list as the gh command a person can run", () => {
    expect(typed(["run", "list", "--repo", "corekraft/kore"])).toBe(
      "`gh run list --repo corekraft/kore`",
    );
  });

  it("tells the person to rerun the pull request check", () => {
    expect(rerun(7)).toBe("then rerun `harness pr check 7`.");
  });
});
