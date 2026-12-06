import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { fullWorkflowPresent, gatherAppChecks } from "./checks-app.js";
import {
  HEAD,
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
const TARGET = { repo: "corekraft/kore", pr: 7 };
const ROOT = "/repo";
const NOTE = "full run: full.yml not on the default branch yet";
const FULL_YML = [
  "api",
  "repos/corekraft/kore/contents/.github/workflows/full.yml",
];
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

const failed = (stderr: string) => ({ stdout: "", stderr, code: 1 });
const NOT_FOUND = failed("gh: Not Found (HTTP 404)");
const SERVER_ERROR = failed("gh: Internal Server Error (HTTP 500)");
const UNREACHABLE = failed("error connecting to api.github.com");
const PRESENT = ok(JSON.stringify({ name: "full.yml" }));

const gather = (pr: ReturnType<typeof view>) =>
  gatherAppChecks(runner, ROOT, TARGET, pr, REVIEWERS);

beforeEach(() => {
  runner.run.mockReset();
});

describe("fullWorkflowPresent reads full.yml from the default branch", () => {
  it("reads the file with no ref, so a pull request cannot switch the requirement off", async () => {
    runner.run.mockResolvedValueOnce(PRESENT);
    await fullWorkflowPresent(runner, ROOT, "corekraft/kore");
    expect(runner.run).toHaveBeenCalledExactlyOnceWith("gh", FULL_YML, {
      cwd: ROOT,
    });
  });

  it("is true when the file is on the default branch", async () => {
    runner.run.mockResolvedValueOnce(PRESENT);
    expect(await fullWorkflowPresent(runner, ROOT, "corekraft/kore")).toBe(
      true,
    );
  });

  it("is false when gh answers HTTP 404", async () => {
    runner.run.mockResolvedValueOnce(NOT_FOUND);
    expect(await fullWorkflowPresent(runner, ROOT, "corekraft/kore")).toBe(
      false,
    );
  });

  it("is true when gh answers HTTP 500, so the rule stays closed on failure", async () => {
    runner.run.mockResolvedValueOnce(SERVER_ERROR);
    expect(await fullWorkflowPresent(runner, ROOT, "corekraft/kore")).toBe(
      true,
    );
  });

  it("is true when gh fails without an HTTP status", async () => {
    runner.run.mockResolvedValueOnce(UNREACHABLE);
    expect(await fullWorkflowPresent(runner, ROOT, "corekraft/kore")).toBe(
      true,
    );
  });
});

describe("gatherAppChecks when full.yml is on the default branch", () => {
  it("returns ci, coverage and principlesReview with no scan key, and no notes", async () => {
    runner.run
      .mockResolvedValueOnce(PRESENT)
      .mockResolvedValueOnce(runList([{ id: 777, headSha: HEAD }]))
      .mockResolvedValueOnce(
        runView([{ name: "full", conclusion: "success" }]),
      );
    const result = await gather(
      view({
        rollup: [rollupCheck("check"), rollupCheck("scan")],
        comments: clean,
      }),
    );
    expect(result).toEqual({
      checks: {
        ci: { result: "pass" },
        coverage: { result: "pass" },
        principlesReview: { result: "pass" },
      },
      unverified: [],
    });
    expect(Object.keys(result.checks)).not.toContain("scan");
  });

  it("is missing coverage when no full run exists for the head, and adds no note", async () => {
    runner.run
      .mockResolvedValueOnce(PRESENT)
      .mockResolvedValueOnce(runList([]));
    const result = await gather(view({ comments: clean }));
    expect(result.checks.coverage).toEqual({
      result: "missing",
      detail:
        "no full run for abc1234: land it through harness queue merge, which dispatches full.yml's full job for the head",
    });
    expect(result.unverified).toEqual([]);
  });

  it("reads the principles review as gatherChecks does", async () => {
    runner.run
      .mockResolvedValueOnce(PRESENT)
      .mockResolvedValueOnce(runList([{ id: 777, headSha: HEAD }]))
      .mockResolvedValueOnce(
        runView([{ name: "full", conclusion: "success" }]),
      );
    const result = await gather(view({ rollup: [rollupCheck("check")] }));
    expect(result.checks.principlesReview).toEqual({
      result: "missing",
      detail:
        "no `principles-review:` comment; run the principles-review agent and post its verdict as `principles-review: No violations.` or `principles-review: <n> violations`",
    });
  });
});

describe("gatherAppChecks when full.yml is not on the default branch", () => {
  it("takes coverage from the head's check job and makes no run list or run view call", async () => {
    runner.run.mockResolvedValueOnce(NOT_FOUND);
    const result = await gather(
      view({ rollup: [rollupCheck("check")], comments: clean }),
    );
    expect(result.checks.coverage).toEqual({ result: "pass" });
    expect(runner.run).toHaveBeenCalledExactlyOnceWith("gh", FULL_YML, {
      cwd: ROOT,
    });
  });

  it("is not pass when the head's check job failed, with its conclusion as the detail", async () => {
    runner.run.mockResolvedValueOnce(NOT_FOUND);
    const result = await gather(
      view({
        rollup: [rollupCheck("check", "COMPLETED", "FAILURE", "")],
        comments: clean,
      }),
    );
    expect(result.checks.coverage).toEqual({
      result: "fail",
      detail: "check: FAILURE",
    });
  });

  it("names the absent workflow in unverified, and that note does not block the report", async () => {
    runner.run.mockResolvedValueOnce(NOT_FOUND);
    const result = await gather(
      view({ rollup: [rollupCheck("check")], comments: clean }),
    );
    expect(result.unverified).toEqual([NOTE]);
    expect(result.checks.ci).toEqual({ result: "pass" });
    expect(result.checks.principlesReview).toEqual({ result: "pass" });
  });

  it("reads the full run when gh fails with HTTP 500, and a missing run blocks", async () => {
    runner.run
      .mockResolvedValueOnce(SERVER_ERROR)
      .mockResolvedValueOnce(runList([]));
    const result = await gather(view({ rollup: [rollupCheck("check")] }));
    expect(runner.run).toHaveBeenNthCalledWith(2, "gh", LIST, { cwd: ROOT });
    expect(result.checks.coverage.result).toBe("missing");
    expect(result.unverified).toEqual([]);
  });

  it("never reads a scan job, even when the head has one", async () => {
    runner.run.mockResolvedValueOnce(NOT_FOUND);
    await gather(
      view({
        rollup: [rollupCheck("check"), rollupCheck("scan")],
        comments: clean,
      }),
    );
    expect(runner.run).toHaveBeenCalledTimes(1);
    expect(runner.run).not.toHaveBeenCalledWith("gh", VIEW, expect.anything());
  });
});
