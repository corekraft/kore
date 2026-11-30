import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { gatherChecks } from "./checks.js";
import { REVIEWERS, ok, review, rollupCheck, view } from "./checks-support.js";

/** A CI job as `gh run view --json jobs` lists it, with the steps it ran. */
const ciJob = (
  name: string,
  steps: { name: string; conclusion: string }[],
) => ({
  name,
  steps,
});

/** The `gh run view --json jobs` output for these CI jobs. */
const jobs = (...list: ReturnType<typeof ciJob>[]) =>
  JSON.stringify({ jobs: list });

const runner = { run: vi.fn<Runner["run"]>() };
const clean = [review("principles-review: No violations.")];
const gather = (pr: ReturnType<typeof view>) =>
  gatherChecks(runner, "/repo", "corekraft/kore", pr, REVIEWERS);

/** A CI run's jobs: the two suites that carry coverage, each with its step's conclusion, and the static checks. */
const suiteRun = (kore: string, harness: string) =>
  jobs(
    ciJob("unit-kore", [
      { name: "Kore and reference app unit tests", conclusion: kore },
    ]),
    ciJob("unit-harness", [
      { name: "Harness unit tests", conclusion: harness },
    ]),
    ciJob("static-checks", [{ name: "Harness tests", conclusion: "success" }]),
    ciJob("check", []),
  );

describe("gatherChecks reads CI, scan and the review", () => {
  it("passes every check when CI, scan and each coverage step succeeded", async () => {
    runner.run.mockResolvedValue(ok(suiteRun("success", "success")));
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
    expect(runner.run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      ["run", "view", "777", "--repo", "corekraft/kore", "--json", "jobs"],
      { cwd: "/repo" },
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

/** The URL of one run of a workflow, by its run id. */
const runUrl = (id: number) =>
  `https://github.com/corekraft/kore/actions/runs/${id}/job/1`;

describe("gatherChecks reads the newest check run on the head", () => {
  it("passes CI when the newest run passed, though an older run listed first failed", async () => {
    runner.run.mockResolvedValue(ok(suiteRun("success", "success")));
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
    runner.run.mockResolvedValue(ok(suiteRun("success", "success")));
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
    runner.run.mockResolvedValue(ok(suiteRun("success", "success")));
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
    runner.run.mockResolvedValue(ok(suiteRun("success", "success")));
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
    runner.run.mockResolvedValue(ok(suiteRun("success", "success")));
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

describe("gatherChecks reads scan and coverage from the newest run", () => {
  it("reads scan from its newest run too", async () => {
    const pr = view({
      rollup: [
        rollupCheck("scan", "COMPLETED", "FAILURE", runUrl(100)),
        rollupCheck("scan", "COMPLETED", "SUCCESS", runUrl(200)),
      ],
    });
    expect((await gather(pr)).scan).toEqual({ result: "pass" });
  });

  it("reads coverage from the run of the newest CI check, not the first listed", async () => {
    runner.run.mockResolvedValue(ok(suiteRun("success", "success")));
    const pr = view({
      rollup: [
        rollupCheck("check", "COMPLETED", "FAILURE", runUrl(100)),
        rollupCheck("check", "COMPLETED", "SUCCESS", runUrl(200)),
      ],
    });
    expect((await gather(pr)).coverage).toEqual({ result: "pass" });
    expect(runner.run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      ["run", "view", "200", "--repo", "corekraft/kore", "--json", "jobs"],
      { cwd: "/repo" },
    );
  });
});

describe("gatherChecks reads coverage from the CI run", () => {
  it("is missing, and calls no gh, when CI has no run URL", async () => {
    runner.run.mockClear();
    const pr = view({
      rollup: [rollupCheck("check", "COMPLETED", "SUCCESS", "")],
    });
    expect((await gather(pr)).coverage).toEqual({
      result: "missing",
      detail: "no CI run on the PR to read coverage out of",
    });
    expect(runner.run).not.toHaveBeenCalled();
  });

  it("is missing when gh run view fails", async () => {
    runner.run.mockResolvedValue({ stdout: "", stderr: "boom", code: 1 });
    const pr = view({ rollup: [rollupCheck("check")] });
    expect((await gather(pr)).coverage).toEqual({
      result: "missing",
      detail: "gh run view 777 failed",
    });
  });

  it("is missing when gh returns output that is not JSON", async () => {
    runner.run.mockResolvedValue(ok("not json"));
    const pr = view({ rollup: [rollupCheck("check")] });
    expect((await gather(pr)).coverage).toEqual({
      result: "missing",
      detail: "gh run view 777 returned unreadable output",
    });
  });
});

describe("gatherChecks reads each suite from its own job", () => {
  it("passes coverage when each suite's step succeeded in its own job", async () => {
    runner.run.mockResolvedValue(ok(suiteRun("success", "success")));
    const pr = view({ rollup: [rollupCheck("check")] });
    expect((await gather(pr)).coverage).toEqual({ result: "pass" });
  });

  it("is missing when the job that runs a suite is absent from the run", async () => {
    runner.run.mockResolvedValue(
      ok(
        jobs(
          ciJob("unit-kore", [
            {
              name: "Kore and reference app unit tests",
              conclusion: "success",
            },
          ]),
          ciJob("check", []),
        ),
      ),
    );
    const pr = view({ rollup: [rollupCheck("check")] });
    expect((await gather(pr)).coverage).toEqual({
      result: "missing",
      detail: 'no "unit-harness" job in run 777',
    });
  });

  it("is missing when a suite's step is absent from its own job", async () => {
    runner.run.mockResolvedValue(
      ok(
        jobs(
          ciJob("unit-kore", [
            {
              name: "Kore and reference app unit tests",
              conclusion: "success",
            },
          ]),
          ciJob("unit-harness", []),
        ),
      ),
    );
    const pr = view({ rollup: [rollupCheck("check")] });
    expect((await gather(pr)).coverage).toEqual({
      result: "missing",
      detail:
        'no "Harness unit tests" step in the "unit-harness" job of run 777',
    });
  });

  it("does not count the static checks' Harness tests step as coverage", async () => {
    runner.run.mockResolvedValue(
      ok(
        jobs(
          ciJob("unit-kore", [
            {
              name: "Kore and reference app unit tests",
              conclusion: "success",
            },
          ]),
          ciJob("static-checks", [
            { name: "Harness tests", conclusion: "success" },
          ]),
        ),
      ),
    );
    const pr = view({ rollup: [rollupCheck("check")] });
    expect((await gather(pr)).coverage).toEqual({
      result: "missing",
      detail: 'no "unit-harness" job in run 777',
    });
  });
});

describe("gatherChecks reads each suite step's conclusion", () => {
  it.each([
    ["Kore and reference app unit tests", "failure", "success"],
    ["Harness unit tests", "success", "failure"],
  ])(
    "fails coverage naming the suite step when %s did not succeed",
    async (step, kore, harness) => {
      runner.run.mockResolvedValue(ok(suiteRun(kore, harness)));
      const pr = view({ rollup: [rollupCheck("check")] });
      expect((await gather(pr)).coverage).toEqual({
        result: "fail",
        detail: `${step}: failure`,
      });
    },
  );

  it("is pending coverage while a suite's step has no conclusion yet", async () => {
    runner.run.mockResolvedValue(ok(suiteRun("success", "")));
    const pr = view({ rollup: [rollupCheck("check")] });
    expect((await gather(pr)).coverage).toEqual({
      result: "pending",
      detail: "Harness unit tests: not finished",
    });
  });
});
