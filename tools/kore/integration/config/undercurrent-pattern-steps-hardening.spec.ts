import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  expectApps,
  FETCH_STEP,
  type Fixture,
  git,
  MERGE_BASE_STEP,
  newRoot,
  removeFixtures,
  runChangedStep,
  runScript,
  runStep,
  type StepResult,
} from "./undercurrent-pattern-steps-support.js";

afterEach(async () => {
  await removeFixtures();
});

async function runStepWithFakeGit(
  stepName: string,
  failingCommand: string,
  extra: Record<string, string>,
): Promise<{ result: StepResult; githubEnv: string }> {
  const root = await newRoot();
  const bin = join(root, "bin");
  await mkdir(bin);
  const fakeGit = join(bin, "git");
  await writeFile(
    fakeGit,
    `#!/bin/sh\nif [ "$1" = "${failingCommand}" ]; then echo "fatal: simulated ${failingCommand} failure" >&2; exit 1; fi\nexit 0\n`,
  );
  await chmod(fakeGit, 0o755);
  const githubEnv = join(root, "github-env");
  await writeFile(githubEnv, "");
  const result = runStep(runScript(stepName), root, {
    ...extra,
    PATH: `${bin}:${process.env["PATH"] ?? ""}`,
    GITHUB_ENV: githubEnv,
  });
  return { result, githubEnv: await readFile(githubEnv, "utf8") };
}

test("stops the fetch step with git's error and writes no MAIN_SHA when git cannot fetch main", async () => {
  const { result, githubEnv } = await runStepWithFakeGit(FETCH_STEP, "fetch", {});
  expect(result.status).toBe(1);
  expect(result.stderr).toBe("fatal: simulated fetch failure\n");
  expect(githubEnv).toBe("");
});

test("stops the fetch step with the rev-parse message and writes no MAIN_SHA when git cannot read the present main", async () => {
  const { result, githubEnv } = await runStepWithFakeGit(FETCH_STEP, "rev-parse", {});
  expect(result.status).toBe(1);
  expect(result.stderr).toBe(
    "fatal: simulated rev-parse failure\n" +
      "git rev-parse cannot read refs/remotes/origin/main, so the check has no present main. Check that the fetch above reached origin main, then push again.\n",
  );
  expect(githubEnv).toBe("");
});

test("stops the merge-base step with the merge-base message and writes no BASE when git cannot find the base", async () => {
  const mainSha = "a".repeat(40);
  const headSha = "b".repeat(40);
  const { result, githubEnv } = await runStepWithFakeGit(MERGE_BASE_STEP, "merge-base", {
    MAIN_SHA: mainSha,
    HEAD_SHA: headSha,
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toBe(
    "fatal: simulated merge-base failure\n" +
      `git merge-base failed for main at ${mainSha} and the head ${headSha}, so the check has no base. Check that both commits are in the checkout, then push again.\n`,
  );
  expect(githubEnv).toBe("");
});

async function submoduleFixture(): Promise<Fixture> {
  const root = await newRoot();
  const source = join(root, "lanes-source");
  await mkdir(source, { recursive: true });
  git(source, ["init", "--quiet"]);
  await writeFile(join(source, "index.ts"), "one\n");
  git(source, ["add", "-A"]);
  git(source, ["commit", "--quiet", "-m", "lanes one"]);
  const repo = join(root, "repo");
  await mkdir(repo, { recursive: true });
  git(repo, ["init", "--quiet"]);
  await writeFile(join(repo, "README.md"), "base\n");
  git(repo, ["-c", "protocol.file.allow=always", "submodule", "--quiet", "add", source, "apps/lanes"]);
  git(repo, ["config", "-f", ".gitmodules", "submodule.apps/lanes.ignore", "all"]);
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "--quiet", "-m", "base"]);
  const base = git(repo, ["rev-parse", "HEAD"]).trim();
  const lanes = join(repo, "apps", "lanes");
  await writeFile(join(lanes, "index.ts"), "two\n");
  git(lanes, ["add", "-A"]);
  git(lanes, ["commit", "--quiet", "-m", "lanes two"]);
  const lanesSha = git(lanes, ["rev-parse", "HEAD"]).trim();
  git(repo, ["update-index", "--cacheinfo", `160000,${lanesSha},apps/lanes`]);
  git(repo, ["commit", "--quiet", "-m", "change"]);
  const head = git(repo, ["rev-parse", "HEAD"]).trim();
  return { root, repo, base, head };
}

test("reports apps/lanes when a submodule below apps/lanes moves and .gitmodules ignores it", async () => {
  const workspace = await submoduleFixture();
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "apps/lanes");
});
