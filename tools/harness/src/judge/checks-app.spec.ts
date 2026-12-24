import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { coverage, job, type PrView } from "./checks.js";
import { principlesCheck } from "./checks-review.js";
import { fullWorkflowPresent, gatherAppChecks } from "./checks-app.js";
import { REVIEWERS, ok, view } from "./checks-support.js";

vi.mock("./checks.js");
vi.mock("./checks-review.js");

const runner = { run: vi.fn<Runner["run"]>() };
const TARGET = { repo: "corekraft/kore", pr: 7, trust: undefined };
const ROOT = "/repo";
const NOTE = "full run: full.yml not on the default branch yet";
const FULL_YML = [
  "api",
  "repos/corekraft/kore/contents/.github/workflows/full.yml",
];

const failed = (stderr: string) => ({ stdout: "", stderr, code: 1 });
const NOT_FOUND = failed("gh: Not Found (HTTP 404)");
const SERVER_ERROR = failed("gh: Internal Server Error (HTTP 500)");
const UNREACHABLE = failed("error connecting to api.github.com");
const PRESENT = ok(JSON.stringify({ name: "full.yml" }));

const PASS = { result: "pass" } as const;
const PR: PrView = view({ comments: [] });

const gather = () => gatherAppChecks(runner, ROOT, TARGET, PR, REVIEWERS);

beforeEach(() => {
  runner.run.mockReset();
  vi.mocked(job).mockReset();
  vi.mocked(coverage).mockReset();
  vi.mocked(principlesCheck).mockReset();
  vi.mocked(job).mockReturnValue(PASS);
  vi.mocked(coverage).mockResolvedValue(PASS);
  vi.mocked(principlesCheck).mockResolvedValue(PASS);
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
    runner.run.mockResolvedValueOnce(PRESENT);
    const result = await gather();
    expect(result).toEqual({
      checks: { ci: PASS, coverage: PASS, principlesReview: PASS },
      unverified: [],
    });
    expect(Object.keys(result.checks)).not.toContain("scan");
  });

  it("reads ci from the check job and never from the scan job", async () => {
    runner.run.mockResolvedValueOnce(PRESENT);
    await gather();
    expect(job).toHaveBeenCalledWith(PR, "check");
    expect(job).not.toHaveBeenCalledWith(PR, "scan");
  });

  it("takes coverage from coverage(), so a missing full run blocks and adds no note", async () => {
    const missing = {
      result: "missing",
      detail:
        "no full run for abc1234: land it through harness queue merge, which dispatches full.yml's full job for the head",
    } as const;
    vi.mocked(coverage).mockResolvedValueOnce(missing);
    runner.run.mockResolvedValueOnce(PRESENT);
    const result = await gather();
    expect(result.checks.coverage).toEqual(missing);
    expect(result.unverified).toEqual([]);
    expect(coverage).toHaveBeenCalledWith(runner, ROOT, TARGET, PR);
  });

  it("hands coverage the full runs it is given", async () => {
    const runs = [
      {
        databaseId: 9,
        headSha: PR.headSha,
        status: "completed",
        url: "https://github.com/corekraft/kore/actions/runs/9",
      },
    ];
    runner.run.mockResolvedValueOnce(PRESENT);
    const target = { ...TARGET, runs };
    await gatherAppChecks(runner, ROOT, target, PR, REVIEWERS);
    expect(coverage).toHaveBeenCalledWith(runner, ROOT, target, PR);
  });

  it("takes the principles review from principlesCheck with the reviewers", async () => {
    const missing = { result: "missing", detail: "no review" } as const;
    vi.mocked(principlesCheck).mockResolvedValueOnce(missing);
    runner.run.mockResolvedValueOnce(PRESENT);
    const result = await gather();
    expect(principlesCheck).toHaveBeenCalledWith(
      { runner, root: ROOT, repo: TARGET.repo },
      PR,
      REVIEWERS,
      undefined,
      undefined,
    );
    expect(result.checks.principlesReview).toEqual(missing);
  });

  it("takes the principles review with the carry the target names, so a verdict carries", async () => {
    const carry = { base: "main", carryOn: true };
    runner.run.mockResolvedValueOnce(PRESENT);
    await gatherAppChecks(runner, ROOT, { ...TARGET, carry }, PR, REVIEWERS);
    expect(principlesCheck).toHaveBeenCalledWith(
      expect.anything(),
      PR,
      REVIEWERS,
      carry,
      undefined,
    );
  });
});

describe("gatherAppChecks passes the trust the target names to the principles review", () => {
  it("takes the principles review with the trust the target names, so an outside verdict is refused", async () => {
    const trust = { owner: "junners" };
    runner.run.mockResolvedValueOnce(PRESENT);
    await gatherAppChecks(runner, ROOT, { ...TARGET, trust }, PR, REVIEWERS);
    expect(principlesCheck).toHaveBeenCalledWith(
      expect.anything(),
      PR,
      REVIEWERS,
      undefined,
      trust,
    );
  });
});

describe("gatherAppChecks when full.yml is not on the default branch", () => {
  it("takes coverage from the head's check job and does not call coverage()", async () => {
    runner.run.mockResolvedValueOnce(NOT_FOUND);
    const result = await gather();
    expect(result.checks.coverage).toEqual(PASS);
    expect(coverage).not.toHaveBeenCalled();
    expect(runner.run).toHaveBeenCalledExactlyOnceWith("gh", FULL_YML, {
      cwd: ROOT,
    });
  });

  it("is not pass when the head's check job failed, with its detail", async () => {
    const failing = { result: "fail", detail: "check: FAILURE" } as const;
    vi.mocked(job).mockReturnValue(failing);
    runner.run.mockResolvedValueOnce(NOT_FOUND);
    const result = await gather();
    expect(result.checks.coverage).toEqual(failing);
  });

  it("names the absent workflow in unverified, and that note does not block the report", async () => {
    runner.run.mockResolvedValueOnce(NOT_FOUND);
    const result = await gather();
    expect(result.unverified).toEqual([NOTE]);
    expect(result.checks.ci).toEqual(PASS);
    expect(result.checks.principlesReview).toEqual(PASS);
  });

  it("reads the full run through coverage() when gh fails with HTTP 500", async () => {
    runner.run.mockResolvedValueOnce(SERVER_ERROR);
    const result = await gather();
    expect(coverage).toHaveBeenCalledWith(runner, ROOT, TARGET, PR);
    expect(result.unverified).toEqual([]);
  });

  it("never reads the scan job, even when the head has one", async () => {
    runner.run.mockResolvedValueOnce(NOT_FOUND);
    await gather();
    expect(job).not.toHaveBeenCalledWith(PR, "scan");
    expect(runner.run).toHaveBeenCalledTimes(1);
  });
});
