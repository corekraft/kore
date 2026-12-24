import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { gatherChecks } from "./checks.js";
import {
  HEAD,
  REVIEWERS,
  ok,
  runList,
  runView,
  view,
} from "./checks-support.js";

vi.mock("./full-run-args.js", () => ({
  FULL_JOB: "full",
  FULL_WORKFLOW: "full.yml",
  fullRunListArgs: (repo: string) => [
    "run",
    "list",
    "--repo",
    repo,
    "--workflow",
    "full.yml",
    "--event",
    "workflow_dispatch",
    "--limit",
    "100",
    "--json",
    "databaseId,headSha,status,url",
  ],
  viewArgs: (repo: string, run: number) => [
    "run",
    "view",
    String(run),
    "--repo",
    repo,
    "--json",
    "status,jobs,url",
  ],
  ghCause: (stderr: string) => stderr.trim() || "gh printed no error text",
  typed: (args: string[]) => `\`gh ${args.join(" ")}\``,
  rerun: (pr: number) => `then rerun \`harness pr check ${pr}\`.`,
}));

vi.mock("./checks-review.js", () => ({
  principlesCheck: vi.fn(async () => ({ result: "pass" })),
  reviewCheck: vi.fn(() => ({ result: "pass" })),
  current: vi.fn(),
}));

const runner = { run: vi.fn<Runner["run"]>() };
const TARGET = { repo: "corekraft/kore", pr: 7, trust: undefined };
const gather = (pr: ReturnType<typeof view>) =>
  gatherChecks(runner, "/repo", TARGET, pr, REVIEWERS);
const LIST_BY_HAND =
  "`gh run list --repo corekraft/kore --workflow full.yml --event workflow_dispatch --limit 100 --json databaseId,headSha,status,url`";
const VIEW_BY_HAND =
  "`gh run view 777 --repo corekraft/kore --json status,jobs,url`";
const NEXT = "then rerun `harness pr check 7`.";

beforeEach(() => {
  runner.run.mockReset();
  runner.run.mockResolvedValue(runList([]));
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
      detail: `gh run list failed: HTTP 403: Resource not accessible. Check \`gh auth status\`, ${NEXT}`,
    });
  });

  it("says gh printed no error text when gh run list fails silently", async () => {
    runner.run.mockResolvedValueOnce({ stdout: "", stderr: "  ", code: 1 });
    expect((await gather(view())).coverage).toEqual({
      result: "missing",
      detail: `gh run list failed: gh printed no error text. Check \`gh auth status\`, ${NEXT}`,
    });
  });

  it("is missing, with gh's stderr and the list command to run by hand, when gh run list prints output that is not JSON", async () => {
    runner.run.mockResolvedValueOnce({
      stdout: "not json",
      stderr: "warning: stale cache\n",
      code: 0,
    });
    expect((await gather(view())).coverage).toEqual({
      result: "missing",
      detail: `gh run list returned unreadable output, not a JSON list: warning: stale cache. Run ${LIST_BY_HAND} by hand to see what it printed, ${NEXT}`,
    });
  });
});

describe("gatherChecks reads the full job's conclusion from the run", () => {
  it("is missing, with gh's error and the next step, when gh run view fails", async () => {
    runner.run
      .mockResolvedValueOnce(runList([{ id: 777, headSha: HEAD }]))
      .mockResolvedValueOnce({ stdout: "", stderr: "boom", code: 1 });
    expect((await gather(view())).coverage).toEqual({
      result: "missing",
      detail: `gh run view 777 failed: boom. Check \`gh auth status\`, ${NEXT}`,
    });
  });

  it("is missing, with the view command to run by hand, when gh run view prints output that is not JSON", async () => {
    runner.run
      .mockResolvedValueOnce(runList([{ id: 777, headSha: HEAD }]))
      .mockResolvedValueOnce(ok("garbage"));
    expect((await gather(view())).coverage).toEqual({
      result: "missing",
      detail: `gh run view 777 returned unreadable output, not a JSON object: gh printed no error text. Run ${VIEW_BY_HAND} by hand to see what it printed, ${NEXT}`,
    });
  });

  it("is missing, and says to land the head, when the run has no full job, so the full suites did not run", async () => {
    runner.run
      .mockResolvedValueOnce(runList([{ id: 777, headSha: HEAD }]))
      .mockResolvedValueOnce(
        runView([{ name: "fast", conclusion: "success" }]),
      );
    expect((await gather(view())).coverage).toEqual({
      result: "missing",
      detail:
        'no "full" job in run 777, so that run did not run the full suites: land it through `harness queue merge`, which dispatches full.yml\'s full job for the head',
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
