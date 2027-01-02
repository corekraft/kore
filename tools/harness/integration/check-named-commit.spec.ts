import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const REFUSAL_NAME = "Refuse a named commit that is not on main";

type Step = {
  name?: string;
  if?: string;
  env?: Record<string, string>;
  run?: string;
};
type Workflow = { jobs: Record<string, { steps?: Step[] }> };

function refusal(): Step {
  const workflow: Workflow = JSON.parse(
    execFileSync("yq", ["-o=json", ".", join(repo, ".github/workflows/check.yml")], {
      encoding: "utf8",
    }),
  );
  const step = workflow.jobs.scan?.steps?.find((s) => s.name === REFUSAL_NAME);
  if (step === undefined) {
    throw new Error(
      `check.yml job scan has no step named "${REFUSAL_NAME}". Restore it.`,
    );
  }
  return step;
}

type Fixture = { folder: string; onMain: string; offMain: string };

function fixture(): Fixture {
  const folder = mkdtempSync(join(tmpdir(), "named-commit-"));
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=check", "-c", "user.email=check@example.invalid", ...args],
      { cwd: folder, encoding: "utf8", env: cleanGitEnv({ ...process.env }) },
    ).trim();
  git("init", "-q", "-b", "main");
  git("commit", "-q", "--allow-empty", "-m", "on main");
  const onMain = git("rev-parse", "HEAD");
  git("update-ref", "refs/remotes/origin/main", onMain);
  git("checkout", "-q", "-b", "side");
  git("commit", "-q", "--allow-empty", "-m", "off main");
  const offMain = git("rev-parse", "HEAD");
  return { folder, onMain, offMain };
}

describe("the named-commit refusal of check", () => {
  let fx: Fixture;

  beforeAll(() => {
    fx = fixture();
  });

  afterAll(() => {
    rmSync(fx.folder, { recursive: true, force: true });
  });

  function runRefusal(sha: string, branch: string) {
    return spawnSync(
      "bash",
      ["--noprofile", "--norc", "-eo", "pipefail", "-c", refusal().run ?? ""],
      {
        cwd: fx.folder,
        env: cleanGitEnv({
          ...process.env,
          EVENT_NAME: "workflow_dispatch",
          REF_NAME: branch,
          SHA: sha,
        }),
        encoding: "utf8",
      },
    );
  }

  it("a named commit that is on main passes, on a dispatch on main", () => {
    const run = runRefusal(fx.onMain, "main");
    expect(run.status, run.stderr).toBe(0);
  });

  it("a named commit that is not on main ends red, and names the commit", () => {
    const run = runRefusal(fx.offMain, "main");
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(`Commit ${fx.offMain} is not on main`);
  });

  it("a named value that is not a full 40-character commit ends red", () => {
    for (const value of ["main", "HEAD", fx.onMain.slice(0, 12)]) {
      const run = runRefusal(value, "main");
      expect(run.status, value).toBe(1);
      expect(run.stderr, value).toContain("full 40-character commit");
    }
  });

  it("a named commit ends red on the release branch, because check tests a named commit only on main", () => {
    const run = runRefusal(fx.onMain, "release-please--branches--main");
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("only on a dispatch on main");
  });
});
