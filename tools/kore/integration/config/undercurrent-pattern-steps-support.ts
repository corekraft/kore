import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";
import { parse } from "yaml";

interface WorkflowStep { name?: string; run?: string; }
interface Workflow { jobs?: Record<string, { env?: Record<string, string>; steps?: WorkflowStep[] }>; }
export interface Fixture { root: string; repo: string; base: string; head: string; }
export interface StepResult { status: number | null; stdout: string; stderr: string; }

export const CHANGED_STEP = "Find the published app folders that the pull request changes";
export const JUDGE_STEP = "Judge each changed published app on each squash message with the safety-pattern check, the identity source on";
export const FETCH_STEP = "Fetch the present main";
export const MERGE_BASE_STEP = "Find the merge base of the pull request";
const workflowPath = fileURLToPath(
  new URL("../../../../.github/workflows/undercurrent-pattern-check.yml", import.meta.url),
);
const workflow = parse(await readFile(workflowPath, "utf8")) as Workflow;
const job = workflow.jobs?.["undercurrent-pattern"];
const publishedApps = job?.env?.["PUBLISHED_APPS"] ?? "";
const directories: string[] = [];
export const REPORT = '{"verdict":"pass","findings":[]}';

export async function removeFixtures(): Promise<void> {
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
}

export async function newRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "kore-pattern-steps-"));
  directories.push(root);
  return root;
}

export function runScript(stepName: string): string {
  const step = job?.steps?.find((candidate) => candidate.name === stepName);
  if (step?.run === undefined) {
    throw new Error(`the workflow has no run script for the step "${stepName}"`);
  }
  return step.run;
}

export function git(repo: string, args: string[]): string {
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
    throw new Error(
      `git ${args.join(" ")} failed with exit ${result.status}. stderr: "${result.stderr}" stdout: "${result.stdout}"`,
    );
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

export async function fixture(
  changes: Record<string, string | null>,
  baseChanges: Record<string, string> = {},
): Promise<Fixture> {
  const root = await newRoot();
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

export function runStep(script: string, cwd: string, extra: Record<string, string>): StepResult {
  const result = spawnSync("bash", ["-c", script], {
    cwd,
    encoding: "utf8",
    env: Object.fromEntries(
      Object.entries({ ...process.env, ...extra }).filter(([name]) => !name.startsWith("GIT_")),
    ),
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

export async function runChangedStep(workspace: Fixture): Promise<StepResult & { output: string }> {
  const output = join(workspace.root, "github-output");
  const result = runStep(runScript(CHANGED_STEP), workspace.repo, workflowEnv(workspace, output));
  const text = result.status === 0 ? await readFile(output, "utf8") : "";
  return { ...result, output: text };
}

export function expectApps(output: string, apps: string): void {
  expect(output.split("\n").filter(Boolean)).toEqual([`apps=${apps}`]);
}

const VERDICTS = {
  pass: '{ verdict: "pass", findings: [] }',
  fail: '{ verdict: "fail", findings: ["missing pattern"] }',
  "fail-undercurrent":
    'app === "apps/undercurrent" ? { verdict: "fail", findings: ["missing pattern"] } : { verdict: "pass", findings: [] }',
} as const;

export type VerdictMode = keyof typeof VERDICTS;

function koreSource(mode: VerdictMode): string {
  return `#!/usr/bin/env node
const { appendFileSync } = require("node:fs");
const path = process.argv[3] ?? "";
const app = path.split("/").slice(-2).join("/");
const message = path.includes("commit-messages") ? "commit-messages" : "pull-request-body";
appendFileSync(process.env.MARKER, app + " " + message + "\\n");
console.log(JSON.stringify(${VERDICTS[mode]}));
`;
}

export async function judge(
  workspace: Fixture,
  apps: string,
  mode: VerdictMode,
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
