import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { gatherChecks } from "./checks.js";
import {
  HEAD,
  OTHER_HEAD,
  REVIEWERS,
  ok,
  review,
  rollupCheck,
  runList,
  runView,
  view,
} from "./checks-support.js";

const runner = { run: vi.fn<Runner["run"]>() };
const clean = [review("principles-review: No violations.")];
const gather = (pr: ReturnType<typeof view>) =>
  gatherChecks(runner, "/repo", "corekraft/kore", pr, REVIEWERS);
const LIST = [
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
  "databaseId,headSha,url",
];
const VIEW = [
  "run",
  "view",
  "777",
  "--repo",
  "corekraft/kore",
  "--json",
  "status,jobs,url",
];

beforeEach(() => {
  runner.run.mockReset();
  runner.run.mockResolvedValue(runList([]));
});

describe("gatherChecks reads CI, scan and the review", () => {
  it("passes every check when CI, scan and the full job of the head's run succeeded", async () => {
    runner.run
      .mockResolvedValueOnce(runList([{ id: 777, headSha: HEAD }]))
      .mockResolvedValueOnce(
        runView([{ name: "full", conclusion: "success" }]),
      );
    const pr = view({
      rollup: [rollupCheck("check"), rollupCheck("scan")],
      comments: clean,
    });
    expect(await gather(pr)).toEqual({
      ci: { result: "pass" },
      scan: { result: "pass" },
      coverage: { result: "pass" },
      principlesReview: { result: "pass" },
    });
  });

  it("fails CI with its conclusion as the detail", async () => {
    const pr = view({
      rollup: [rollupCheck("check", "COMPLETED", "FAILURE", "")],
    });
    expect((await gather(pr)).ci).toEqual({
      result: "fail",
      detail: "check: FAILURE",
    });
  });

  it("is pending while scan is still running", async () => {
    const pr = view({ rollup: [rollupCheck("scan", "IN_PROGRESS", "", "")] });
    expect((await gather(pr)).scan).toEqual({
      result: "pending",
      detail: "scan: IN_PROGRESS",
    });
  });

  it("is missing when the PR has no check of that name", async () => {
    expect((await gather(view())).scan).toEqual({
      result: "missing",
      detail: 'no "scan" check on the PR',
    });
  });
});

describe("gatherChecks reads coverage from the full job of a dispatched run for the head", () => {
  it("is missing, and names the queue, when no full run was dispatched for the head", async () => {
    runner.run.mockResolvedValueOnce(runList([]));
    expect((await gather(view())).coverage).toEqual({
      result: "missing",
      detail:
        "no full run for abc1234: land it through harness queue merge, which dispatches full.yml's full job for the head",
    });
    expect(runner.run).toHaveBeenCalledExactlyOnceWith("gh", LIST, {
      cwd: "/repo",
    });
  });

  it("ignores a full run for another head, even when it is the newest", async () => {
    runner.run.mockResolvedValueOnce(
      runList([{ id: 900, headSha: OTHER_HEAD }]),
    );
    expect((await gather(view())).coverage).toEqual({
      result: "missing",
      detail:
        "no full run for abc1234: land it through harness queue merge, which dispatches full.yml's full job for the head",
    });
    expect(runner.run).toHaveBeenCalledTimes(1);
  });

  it("reads the newest run for the head, past runs of other heads", async () => {
    runner.run
      .mockResolvedValueOnce(
        runList([
          { id: 900, headSha: OTHER_HEAD },
          { id: 777, headSha: HEAD },
        ]),
      )
      .mockResolvedValueOnce(
        runView([{ name: "full", conclusion: "success" }]),
      );
    expect((await gather(view())).coverage).toEqual({ result: "pass" });
    expect(runner.run).toHaveBeenNthCalledWith(2, "gh", VIEW, { cwd: "/repo" });
  });
});

describe("gatherChecks reads the full run's answers from gh", () => {
  it("is missing, and names gh's error and the next step, when gh run list fails", async () => {
    runner.run.mockResolvedValueOnce({
      stdout: "",
      stderr: "HTTP 403: Resource not accessible\n",
      code: 1,
    });
    expect((await gather(view())).coverage).toEqual({
      result: "missing",
      detail:
        "gh run list failed: HTTP 403: Resource not accessible. Check `gh auth status`, then rerun the precheck.",
    });
  });

  it("says gh printed no error text when gh run list fails silently", async () => {
    runner.run.mockResolvedValueOnce({ stdout: "", stderr: "  ", code: 1 });
    expect((await gather(view())).coverage).toEqual({
      result: "missing",
      detail:
        "gh run list failed: gh printed no error text. Check `gh auth status`, then rerun the precheck.",
    });
  });

  it("is missing when gh run list returns output that is not JSON", async () => {
    runner.run.mockResolvedValueOnce(ok("not json"));
    expect((await gather(view())).coverage).toEqual({
      result: "missing",
      detail: "gh run list returned unreadable output",
    });
  });
});

describe("gatherChecks reads the full job's conclusion from the run", () => {
  it("is missing when gh run view fails", async () => {
    runner.run
      .mockResolvedValueOnce(runList([{ id: 777, headSha: HEAD }]))
      .mockResolvedValueOnce({ stdout: "", stderr: "boom", code: 1 });
    expect((await gather(view())).coverage).toEqual({
      result: "missing",
      detail: "gh run view 777 failed",
    });
  });

  it("is missing when the run has no full job, so the full suites did not run", async () => {
    runner.run
      .mockResolvedValueOnce(runList([{ id: 777, headSha: HEAD }]))
      .mockResolvedValueOnce(
        runView([{ name: "fast", conclusion: "success" }]),
      );
    expect((await gather(view())).coverage).toEqual({
      result: "missing",
      detail: 'no "full" job in run 777',
    });
  });

  it("fails coverage naming the full job when it did not succeed", async () => {
    runner.run
      .mockResolvedValueOnce(runList([{ id: 777, headSha: HEAD }]))
      .mockResolvedValueOnce(
        runView([{ name: "full", conclusion: "failure" }]),
      );
    expect((await gather(view())).coverage).toEqual({
      result: "fail",
      detail: "full: failure",
    });
  });

  it("is pending coverage while the full job has no conclusion yet", async () => {
    runner.run
      .mockResolvedValueOnce(runList([{ id: 777, headSha: HEAD }]))
      .mockResolvedValueOnce(
        runView([{ name: "full", conclusion: "" }], "in_progress"),
      );
    expect((await gather(view())).coverage).toEqual({
      result: "pending",
      detail: "full: not finished",
    });
  });
});
