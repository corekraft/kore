import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const GUARD_NAME = "Refuse a dispatch on a branch that check does not run on";

type Step = {
  name?: string;
  uses?: string;
  if?: string;
  env?: Record<string, string>;
  run?: string;
};
type Job = { if?: string; steps?: Step[] };
type Workflow = { jobs: Record<string, Job> };

function workflow(file: string): Workflow {
  return JSON.parse(
    execFileSync("yq", ["-o=json", ".", join(repo, ".github/workflows", file)], {
      encoding: "utf8",
    }),
  );
}

function guard(job: string): Step {
  const step = workflow("check.yml").jobs[job]?.steps?.find(
    (s) => s.name === GUARD_NAME,
  );
  if (step === undefined) {
    throw new Error(
      `check.yml job ${job} has no step named "${GUARD_NAME}". Restore it.`,
    );
  }
  return step;
}

function runInEmptyFolder(run: string, env: Record<string, string>) {
  const folder = mkdtempSync(join(tmpdir(), "guard-empty-"));
  try {
    return spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", run], {
      cwd: folder,
      env: cleanGitEnv({ ...process.env, ...env }),
      encoding: "utf8",
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function runGuard(job: string, event: string, branch: string) {
  const step = guard(job);
  const literal = Object.fromEntries(
    Object.entries(step.env ?? {}).filter(([, value]) => !value.includes("${{")),
  );
  return runInEmptyFolder(step.run ?? "", {
    ...literal,
    EVENT_NAME: event,
    REF_NAME: branch,
  });
}

function refusesDispatchOnOtherBranchInEveryJob(): void {
  for (const [job, body] of Object.entries(workflow("check.yml").jobs)) {
    expect(body.steps?.[0]?.name, `check job ${job}`).toBe(GUARD_NAME);
    expect(guard(job).if, `check job ${job}`).toBeUndefined();
    const run = runGuard(job, "workflow_dispatch", "batch/x");
    expect(run.status, `check job ${job}`).toBe(1);
    expect(run.stderr, `check job ${job}`).toContain(
      "check runs on a dispatch only on main",
    );
  }
}

describe("the dispatch guard of check", () => {
  it("a dispatch on another branch ends red, and names the branch and the two branches check runs on", () => {
    const run = runGuard("check", "workflow_dispatch", "batch/x");
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("this dispatch is on batch/x");
    expect(run.stderr).toContain("main and on release-please--branches--main");
  });

  it("a dispatch on main and on the release branch passes, in a folder with no repository file", () => {
    for (const branch of ["main", "release-please--branches--main"]) {
      expect(runGuard("check", "workflow_dispatch", branch).status, branch).toBe(0);
    }
  });

  it("a pull request or a push passes the guard on any branch", () => {
    for (const event of ["pull_request", "push"]) {
      expect(runGuard("check", event, "batch/x").status, event).toBe(0);
    }
  });

  it("the guard is the first step of check, with no condition, and check is never skipped", () => {
    const job = workflow("check.yml").jobs.check;
    expect(job?.if).toBe("always()");
    expect(job?.steps?.[0]?.name).toBe(GUARD_NAME);
    expect(guard("check").if).toBeUndefined();
  });

  it("every job of check runs the guard as its first step, with no condition, and each refuses a dispatch on another branch", () => {
    refusesDispatchOnOtherBranchInEveryJob();
  });

  it("every job of check passes a dispatch on main and on the release branch, and a pull request on any branch", () => {
    for (const job of Object.keys(workflow("check.yml").jobs)) {
      for (const branch of ["main", "release-please--branches--main"]) {
        expect(
          runGuard(job, "workflow_dispatch", branch).status,
          `check job ${job} on ${branch}`,
        ).toBe(0);
      }
      expect(
        runGuard(job, "pull_request", "batch/x").status,
        `check job ${job} on a pull request`,
      ).toBe(0);
    }
  });

  it("the guard text reads no file of the repository", () => {
    for (const job of Object.keys(workflow("check.yml").jobs)) {
      expect(guard(job).run, `check job ${job}`).not.toMatch(/\.github\//);
      expect(guard(job).run, `check job ${job}`).not.toMatch(/^\s*bash /m);
    }
  });

  it("a run text that reads a repository file fails in an empty folder", () => {
    const run = runInEmptyFolder("bash .github/scripts/resolve-check-range.sh", {});
    expect(run.status).not.toBe(0);
  });

  it("each job that runs a script of the repository checks out the repository before that step", () => {
    for (const file of ["check.yml", "integration.yml", "release.yaml"]) {
      for (const [name, job] of Object.entries(workflow(file).jobs)) {
        const steps = job.steps ?? [];
        steps.forEach((step, i) => {
          if (!step.run?.includes(".github/scripts/")) {
            return;
          }
          const checkedOut = steps
            .slice(0, i)
            .some((s) => s.uses?.startsWith("actions/checkout@"));
          expect(checkedOut, `${file} job ${name}, step ${i}`).toBe(true);
        });
      }
    }
  });
});
