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

function guard(): Step {
  const step = workflow("check.yml").jobs.check?.steps?.find(
    (s) => s.name === GUARD_NAME,
  );
  if (step === undefined) {
    throw new Error(`check.yml has no step named "${GUARD_NAME}". Restore it.`);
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

function runGuard(event: string, branch: string) {
  const literal = Object.fromEntries(
    Object.entries(guard().env ?? {}).filter(([, value]) => !value.includes("${{")),
  );
  return runInEmptyFolder(guard().run ?? "", {
    ...literal,
    EVENT_NAME: event,
    REF_NAME: branch,
  });
}

describe("the dispatch guard of the check job", () => {
  it("a dispatch on another branch ends red, and names the branch and the two branches check runs on", () => {
    const run = runGuard("workflow_dispatch", "batch/x");
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("this dispatch is on batch/x");
    expect(run.stderr).toContain("main and on release-please--branches--main");
  });

  it("a dispatch on main and on the release branch passes, in a folder with no repository file", () => {
    for (const branch of ["main", "release-please--branches--main"]) {
      expect(runGuard("workflow_dispatch", branch).status, branch).toBe(0);
    }
  });

  it("a pull request or a push passes the guard on any branch", () => {
    for (const event of ["pull_request", "push"]) {
      expect(runGuard(event, "batch/x").status, event).toBe(0);
    }
  });

  it("the guard is the first step of check, with no condition, and check is never skipped", () => {
    const job = workflow("check.yml").jobs.check;
    expect(job?.if).toBe("always()");
    expect(job?.steps?.[0]?.name).toBe(GUARD_NAME);
    expect(guard().if).toBeUndefined();
  });

  it("the guard text reads no file of the repository", () => {
    expect(guard().run).not.toMatch(/\.github\//);
    expect(guard().run).not.toMatch(/^\s*bash /m);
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
