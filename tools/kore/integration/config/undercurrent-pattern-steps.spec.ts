import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";
import { parse } from "yaml";

interface WorkflowStep { name?: string; run?: string; }
interface Workflow { jobs?: Record<string, { env?: Record<string, string>; steps?: WorkflowStep[] }>; }
interface Fixture { root: string; repo: string; base: string; head: string; }
interface StepResult { status: number | null; stdout: string; stderr: string; }

const CHANGED_STEP = "Find the published app folders that the pull request changes";
const JUDGE_STEP = "Judge each changed published app on each squash message with the safety-pattern check, the identity source on";
const FETCH_STEP = "Fetch the present main";
const MERGE_BASE_STEP = "Find the merge base of the pull request";
const workflowPath = fileURLToPath(
  new URL("../../../../.github/workflows/undercurrent-pattern-check.yml", import.meta.url),
);
const workflow = parse(await readFile(workflowPath, "utf8")) as Workflow;
const job = workflow.jobs?.["undercurrent-pattern"];
const publishedApps = job?.env?.["PUBLISHED_APPS"] ?? "";
const directories: string[] = [];
const REPORT = '{"verdict":"pass","findings":[]}';

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

function runScript(stepName: string): string {
  const step = job?.steps?.find((candidate) => candidate.name === stepName);
  if (step?.run === undefined) {
    throw new Error(`the workflow has no run script for the step "${stepName}"`);
  }
  return step.run;
}

function git(repo: string, args: string[]): string {
  const result = spawnSync(
    "git",
    [
      "-C", repo, "-c", "user.name=kore-test", "-c", "user.email=test@example.com",
      "-c", "commit.gpgsign=false", ...args,
    ],
    {
      encoding: "utf8",
      env: Object.fromEntries(
        Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
      ),
    },
  );
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  }
  return result.stdout;
}

async function writeFiles(repo: string, files: Record<string, string | null>): Promise<void> {
  for (const [path, text] of Object.entries(files)) {
    if (text === null) {
      await rm(join(repo, path));
      continue;
    }
    await mkdir(dirname(join(repo, path)), { recursive: true });
    await writeFile(join(repo, path), text);
  }
}

async function fixture(
  changes: Record<string, string | null>,
  baseChanges: Record<string, string> = {},
): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "kore-pattern-steps-"));
  directories.push(root);
  const repo = join(root, "repo");
  await mkdir(repo, { recursive: true });
  git(repo, ["init", "--quiet"]);
  await writeFile(join(repo, "README.md"), "base\n");
  await writeFiles(repo, baseChanges);
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "--quiet", "-m", "base"]);
  const base = git(repo, ["rev-parse", "HEAD"]).trim();
  await writeFiles(repo, changes);
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "--quiet", "-m", "change"]);
  const head = git(repo, ["rev-parse", "HEAD"]).trim();
  return { root, repo, base, head };
}

function workflowEnv(workspace: Fixture, output: string): Record<string, string> {
  return {
    BASE: workspace.base,
    HEAD_SHA: workspace.head,
    GITHUB_WORKSPACE: workspace.repo,
    GITHUB_OUTPUT: output,
    PUBLISHED_APPS: publishedApps,
  };
}

function runStep(script: string, cwd: string, extra: Record<string, string>): StepResult {
  const result = spawnSync("bash", ["-c", script], {
    cwd,
    encoding: "utf8",
    env: Object.fromEntries(
      Object.entries({ ...process.env, ...extra }).filter(([name]) => !name.startsWith("GIT_")),
    ),
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

async function runChangedStep(workspace: Fixture): Promise<StepResult & { output: string }> {
  const output = join(workspace.root, "github-output");
  const result = runStep(runScript(CHANGED_STEP), workspace.repo, workflowEnv(workspace, output));
  const text = result.status === 0 ? await readFile(output, "utf8") : "";
  return { ...result, output: text };
}

function expectApps(output: string, apps: string): void {
  expect(output.split("\n").filter(Boolean)).toEqual([`apps=${apps}`]);
}

const VERDICTS = {
  pass: '{ verdict: "pass", findings: [] }',
  fail: '{ verdict: "fail", findings: ["missing pattern"] }',
  "fail-undercurrent":
    'app === "apps/undercurrent" ? { verdict: "fail", findings: ["missing pattern"] } : { verdict: "pass", findings: [] }',
} as const;

function koreSource(mode: keyof typeof VERDICTS): string {
  return `#!/usr/bin/env node
const { appendFileSync } = require("node:fs");
const path = process.argv[3] ?? "";
const app = path.split("/").slice(-2).join("/");
const message = path.includes("commit-messages") ? "commit-messages" : "pull-request-body";
appendFileSync(process.env.MARKER, app + " " + message + "\\n");
console.log(JSON.stringify(${VERDICTS[mode]}));
`;
}

async function judge(
  workspace: Fixture,
  apps: string,
  mode: keyof typeof VERDICTS,
): Promise<{ result: StepResult; calls: string[] }> {
  const squash = join(workspace.root, "squash");
  await mkdir(squash);
  await writeFile(join(squash, "commit-messages.txt"), "feat: change\n");
  await writeFile(join(squash, "pull-request-body.txt"), "body\n");
  const kore = join(workspace.root, "kore");
  await writeFile(kore, koreSource(mode));
  await chmod(kore, 0o755);
  const runner = join(workspace.root, "runner");
  await mkdir(runner);
  const marker = join(workspace.root, "marker");
  await writeFile(marker, "");
  const result = runStep(runScript(JUDGE_STEP), workspace.root, {
    ...workflowEnv(workspace, join(workspace.root, "github-output")),
    CHANGED_APPS: apps, SQUASH_DIR: squash, RUNNER_TEMP: runner, KORE: kore, MARKER: marker,
  });
  const calls = (await readFile(marker, "utf8")).split("\n").filter(Boolean);
  return { result, calls };
}

test("reports no changed published app when only an unrelated folder changes", async () => {
  const workspace = await fixture({ "docs/note.md": "one\n" });
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "");
});

test("runs the fixture and steps when the caller environment sets GIT_ variables", async () => {
  const names = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_CONFIG_GLOBAL"];
  const saved = names.map((name) => [name, process.env[name]] as const);
  for (const name of names) {
    process.env[name] = `/nonexistent/${name}`;
  }
  try {
    const workspace = await fixture({ "apps/lanes/index.ts": "one\n" });
    const result = await runChangedStep(workspace);
    expect(result.status).toBe(0);
    expectApps(result.output, "apps/lanes");
  } finally {
    for (const [name, value] of saved) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  }
});

test("reports apps/lanes when only apps/lanes changes", async () => {
  const workspace = await fixture({ "apps/lanes/index.ts": "one\n" });
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "apps/lanes");
});

test("reports each changed published app in PUBLISHED_APPS order", async () => {
  const workspace = await fixture({
    "apps/undercurrent/index.ts": "two\n",
    "apps/agent-runtime/index.ts": "one\n",
  });
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "apps/agent-runtime apps/undercurrent");
});

test("does not count a folder whose name starts with a published app folder", async () => {
  const workspace = await fixture({ "apps/lanes-other/index.ts": "one\n" });
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "");
});

test("reports apps/lanes when a file moves from apps/lanes to docs", async () => {
  const text =
    Array.from({ length: 25 }, (_, index) => `line ${index + 1}`).join("\n") +
    "\n";
  const workspace = await fixture(
    { "apps/lanes/moved.md": null, "docs/moved.md": text },
    { "apps/lanes/moved.md": text },
  );
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "apps/lanes");
});

test("reports apps/lanes when a new file below apps/lanes has a non-ASCII name", async () => {
  const workspace = await fixture({ "apps/lanes/\u00e4.txt": "one\n" });
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "apps/lanes");
});

test("exits 1 and names the app and squash message when kore reports a failing verdict", async () => {
  const workspace = await fixture({ "apps/lanes/index.ts": "one\n" });
  const { result, calls } = await judge(workspace, "apps/lanes", "fail");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("apps/lanes");
  expect(result.stderr).toContain("commit-messages");
  expect(calls).toEqual(["apps/lanes commit-messages"]);
});

test("refuses a pull request that changes more than one published app when one app fails", async () => {
  const workspace = await fixture({
    "apps/lanes/index.ts": "one\n",
    "apps/undercurrent/index.ts": "two\n",
  });
  const { result, calls } = await judge(
    workspace,
    "apps/lanes apps/undercurrent",
    "fail-undercurrent",
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    "One Identity-test line names a test of one app. When the pull request changes code in more than one published app, make one pull request for each app.",
  );
  expect(calls).toEqual([
    "apps/lanes commit-messages",
    "apps/lanes pull-request-body",
    "apps/undercurrent commit-messages",
  ]);
});

test("passes every changed app and prints each report", async () => {
  const workspace = await fixture({
    "apps/lanes/index.ts": "one\n",
    "apps/undercurrent/index.ts": "two\n",
  });
  const { result, calls } = await judge(
    workspace,
    "apps/lanes apps/undercurrent",
    "pass",
  );
  expect(result.status).toBe(0);
  expect(result.stdout.split("\n").filter((line) => line === REPORT)).toEqual([
    REPORT, REPORT, REPORT, REPORT,
  ]);
  expect(calls).toEqual([
    "apps/lanes commit-messages",
    "apps/lanes pull-request-body",
    "apps/undercurrent commit-messages",
    "apps/undercurrent pull-request-body",
  ]);
});

test("reports apps/lanes for a name with a double quote, a tab, a newline and a backslash", async () => {
  const workspace = await fixture({ "apps/lanes/a\"b\tc\nd\\e.txt": "one\n" });
  expectApps((await runChangedStep(workspace)).output, "apps/lanes");
});

test("exits nonzero when git cannot diff the base", async () => {
  const workspace = await fixture({ "apps/lanes/index.ts": "one\n" });
  const result = await runChangedStep({ ...workspace, base: "0".repeat(40) });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("git diff failed");
});

async function runStepWithFakeGit(
  stepName: string,
  failingCommand: string,
  extra: Record<string, string>,
): Promise<{ result: StepResult; githubEnv: string }> {
  const root = await mkdtemp(join(tmpdir(), "kore-pattern-steps-"));
  directories.push(root);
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
  const root = await mkdtemp(join(tmpdir(), "kore-pattern-steps-"));
  directories.push(root);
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
  git(repo, ["add", "apps/lanes"]);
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
