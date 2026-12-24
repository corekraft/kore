import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { gatherChecks } from "./checks.js";
import { principlesCheck } from "./checks-review.js";
import {
  HEAD,
  OTHER_HEAD,
  REVIEWERS,
  review,
  rollupCheck,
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
const clean = [review("principles-review: No violations.")];
const TARGET = { repo: "corekraft/kore", pr: 7, trust: undefined };
const gather = (pr: ReturnType<typeof view>) =>
  gatherChecks(runner, "/repo", TARGET, pr, REVIEWERS);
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
  "databaseId,headSha,status,url",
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

  it("reads the principles review from the review check with the head and the reviewers, and returns its result", async () => {
    vi.mocked(principlesCheck).mockResolvedValueOnce({
      result: "unverified",
      detail: "stubbed",
    });
    const pr = view({ comments: clean });
    expect((await gather(pr)).principlesReview).toEqual({
      result: "unverified",
      detail: "stubbed",
    });
    expect(principlesCheck).toHaveBeenCalledWith(
      { runner, root: "/repo", repo: TARGET.repo },
      pr,
      REVIEWERS,
      undefined,
      undefined,
    );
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

const runUrl = (id: number) =>
  `https://github.com/corekraft/kore/actions/runs/${id}/job/1`;

describe("gatherChecks hands the principles review the carry its target names", () => {
  it("passes the target's carry to the principles check", async () => {
    const CARRY = { base: "main", carryOn: true };
    const pr = view({ comments: clean });
    await gatherChecks(
      runner,
      "/repo",
      { ...TARGET, carry: CARRY },
      pr,
      REVIEWERS,
    );
    expect(principlesCheck).toHaveBeenCalledWith(
      { runner, root: "/repo", repo: TARGET.repo },
      pr,
      REVIEWERS,
      CARRY,
      undefined,
    );
  });
});

describe("gatherChecks reads the newest check run on the head", () => {
  it("passes CI when the newest run passed, though an older run listed first failed", async () => {
    const pr = view({
      rollup: [
        rollupCheck("check", "COMPLETED", "FAILURE", runUrl(100)),
        rollupCheck("check", "COMPLETED", "SUCCESS", runUrl(200)),
      ],
      comments: clean,
    });
    expect((await gather(pr)).ci).toEqual({ result: "pass" });
  });

  it("fails CI when the newest run failed, though an older run listed first passed", async () => {
    const pr = view({
      rollup: [
        rollupCheck("check", "COMPLETED", "SUCCESS", runUrl(100)),
        rollupCheck("check", "COMPLETED", "FAILURE", runUrl(200)),
      ],
    });
    expect((await gather(pr)).ci).toEqual({
      result: "fail",
      detail: "check: FAILURE",
    });
  });

  it("is pending CI when the newest run is still running, though an older run passed", async () => {
    const pr = view({
      rollup: [
        rollupCheck("check", "COMPLETED", "SUCCESS", runUrl(100)),
        rollupCheck("check", "IN_PROGRESS", "", runUrl(200)),
      ],
    });
    expect((await gather(pr)).ci).toEqual({
      result: "pending",
      detail: "check: IN_PROGRESS",
    });
  });
});

describe("gatherChecks picks the newest run by run id, then by start time", () => {
  it("takes the highest run id, not the last one listed", async () => {
    const pr = view({
      rollup: [
        rollupCheck("check", "COMPLETED", "FAILURE", runUrl(200)),
        rollupCheck("check", "COMPLETED", "SUCCESS", runUrl(100)),
      ],
    });
    expect((await gather(pr)).ci).toEqual({
      result: "fail",
      detail: "check: FAILURE",
    });
  });

  it("takes the later start when two check runs of one workflow run share the head", async () => {
    const pr = view({
      rollup: [
        rollupCheck(
          "check",
          "COMPLETED",
          "FAILURE",
          runUrl(100),
          "2026-11-14T09:00:00Z",
        ),
        rollupCheck(
          "check",
          "COMPLETED",
          "SUCCESS",
          runUrl(100),
          "2026-11-14T10:00:00Z",
        ),
      ],
    });
    expect((await gather(pr)).ci).toEqual({ result: "pass" });
  });
});

describe("gatherChecks reads scan from the newest run", () => {
  it("reads scan from its newest run too", async () => {
    const pr = view({
      rollup: [
        rollupCheck("scan", "COMPLETED", "FAILURE", runUrl(100)),
        rollupCheck("scan", "COMPLETED", "SUCCESS", runUrl(200)),
      ],
    });
    expect((await gather(pr)).scan).toEqual({ result: "pass" });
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
