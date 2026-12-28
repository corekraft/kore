import { execFileSync, spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const GUARD = ".github/scripts/check-dispatch-branch.sh";

type Step = {
  name?: string;
  if?: string;
  env?: Record<string, string>;
  run?: string;
};
type Job = { if?: string; steps?: Step[] };

const checkJob = (): Job =>
  (
    JSON.parse(
      execFileSync(
        "yq",
        ["-o=json", ".", join(repo, ".github/workflows/check.yml")],
        { encoding: "utf8" },
      ),
    ) as { jobs: Record<string, Job> }
  ).jobs.check ?? {};

function guard(event: string, branch: string) {
  return spawnSync("bash", [join(repo, GUARD)], {
    env: cleanGitEnv({ ...process.env, EVENT_NAME: event, REF_NAME: branch }),
    encoding: "utf8",
  });
}

describe("the dispatch guard of the check job", () => {
  it("a dispatch on another branch ends red, and names the branch and the two branches check runs on", () => {
    const run = guard("workflow_dispatch", "batch/x");
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("this dispatch is on batch/x");
    expect(run.stderr).toContain(
      "main and on release-please--branches--main",
    );
  });

  it("a dispatch on main and on the release branch passes the guard", () => {
    for (const branch of ["main", "release-please--branches--main"]) {
      expect(guard("workflow_dispatch", branch).status, branch).toBe(0);
    }
  });

  it("a pull request or a push passes the guard on any branch", () => {
    for (const event of ["pull_request", "push"]) {
      expect(guard(event, "batch/x").status, event).toBe(0);
    }
  });

  it("the check job runs the guard as its first step, with no condition, and is never skipped", () => {
    const job = checkJob();
    const first = job.steps?.[0];
    expect(job.if).toBe("always()");
    expect(first?.run).toBe(`bash ${GUARD}`);
    expect(first?.if).toBeUndefined();
    expect(first?.env).toEqual({
      EVENT_NAME: "${{ github.event_name }}",
      REF_NAME: "${{ github.ref_name }}",
    });
  });
});
