import { spawnSync } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";
import { parse } from "yaml";

interface WorkflowStep {
  name?: string;
  run?: string;
}

interface Workflow {
  jobs?: Record<
    string,
    { env?: Record<string, string>; steps?: WorkflowStep[] }
  >;
}

interface Fixture {
  root: string;
  repo: string;
  base: string;
  head: string;
}

interface StepResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

const CHANGED_STEP =
  "Find the published app folders that the pull request changes";
const JUDGE_STEP =
  "Judge each changed published app on each squash message with the safety-pattern check, the identity source on";
const workflowPath = fileURLToPath(
  new URL(
    "../../../../.github/workflows/undercurrent-pattern-check.yml",
    import.meta.url,
  ),
);
const workflow = parse(await readFile(workflowPath, "utf8")) as Workflow;
const job = workflow.jobs?.["undercurrent-pattern"];
const publishedApps = job?.env?.["PUBLISHED_APPS"] ?? "";
const directories: string[] = [];

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

function runScript(stepName: string): string {
  const step = job?.steps?.find((candidate) => candidate.name === stepName);
  if (step?.run === undefined) {
    throw new Error(
      `the workflow has no run script for the step "${stepName}"`,
    );
  }
  return step.run;
}

function git(repo: string, args: string[]): string {
  const result = spawnSync(
    "git",
    [
      "-C",
      repo,
      "-c",
      "user.name=kore-test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    {
      encoding: "utf8",
      env: cleanEnv(),
    },
  );
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  }
  return result.stdout;
}

function cleanEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  );
}

async function writeFiles(
  repo: string,
  files: Record<string, string | null>,
): Promise<void> {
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

function workflowEnv(
  workspace: Fixture,
  output: string,
): Record<string, string> {
  return {
    BASE: workspace.base,
    HEAD_SHA: workspace.head,
    GITHUB_WORKSPACE: workspace.repo,
    GITHUB_OUTPUT: output,
    PUBLISHED_APPS: publishedApps,
  };
}

async function runChangedStep(
  workspace: Fixture,
): Promise<StepResult & { output: string }> {
  const output = join(workspace.root, "github-output");
  const result = runStep(
    runScript(CHANGED_STEP),
    workspace.repo,
    workflowEnv(workspace, output),
  );
  const text = result.status === 0 ? await readFile(output, "utf8") : "";
  return { ...result, output: text };
}

function runStep(
  script: string,
  cwd: string,
  extra: Record<string, string>,
): StepResult {
  const result = spawnSync("bash", ["-c", script], {
    cwd,
    encoding: "utf8",
    env: { ...cleanEnv(), ...extra },
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

function expectApps(output: string, apps: string): void {
  expect(output.split("\n").filter(Boolean)).toEqual([`apps=${apps}`]);
}

test("reports no changed published app when only an unrelated folder changes", async () => {
  const workspace = await fixture({ "docs/note.md": "one\n" });
  const result = await runChangedStep(workspace);
  expect(result.status).toBe(0);
  expectApps(result.output, "");
});

test("runs the fixture and steps when the caller environment sets GIT_ variables", async () => {
  const names = [
    "GIT_DIR",
    "GIT_WORK_TREE",
    "GIT_INDEX_FILE",
    "GIT_OBJECT_DIRECTORY",
    "GIT_CONFIG_GLOBAL",
  ];
  const saved = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  for (const name of names) {
    process.env[name] = `/nonexistent/${name}`;
  }
  try {
    const workspace = await fixture({ "apps/lanes/index.ts": "one\n" });
    const result = await runChangedStep(workspace);
    expect(result.status).toBe(0);
    expectApps(result.output, "apps/lanes");
  } finally {
    for (const name of names) {
      const value = saved[name];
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
  const squash = join(workspace.root, "squash");
  await mkdir(squash);
  await writeFile(join(squash, "commit-messages.txt"), "feat: change lanes\n");
  await writeFile(join(squash, "pull-request-body.txt"), "body\n");
  const kore = join(workspace.root, "kore");
  await writeFile(
    kore,
    `#!/usr/bin/env node\nconsole.log(JSON.stringify({ verdict: "fail", findings: ["missing pattern"] }));\n`,
  );
  await chmod(kore, 0o755);
  const runner = join(workspace.root, "runner");
  await mkdir(runner);
  const output = join(workspace.root, "github-output");
  const result = runStep(runScript(JUDGE_STEP), workspace.root, {
    ...workflowEnv(workspace, output),
    CHANGED_APPS: "apps/lanes",
    SQUASH_DIR: squash,
    RUNNER_TEMP: runner,
    KORE: kore,
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("apps/lanes");
  expect(result.stderr).toContain("commit-messages");
});

test("refuses a pull request that changes more than one published app when one app fails", async () => {
  const workspace = await fixture({
    "apps/lanes/index.ts": "one\n",
    "apps/undercurrent/index.ts": "two\n",
  });
  const squash = join(workspace.root, "squash");
  await mkdir(squash);
  await writeFile(
    join(squash, "commit-messages.txt"),
    "feat: change two apps\n",
  );
  await writeFile(join(squash, "pull-request-body.txt"), "body\n");
  const kore = join(workspace.root, "kore");
  await writeFile(
    kore,
    `#!/usr/bin/env node\nconst app = process.argv[3] ?? "";\nconst fail = app.includes("/apps/lanes");\nconsole.log(JSON.stringify(fail ? { verdict: "fail", findings: ["missing pattern"] } : { verdict: "pass", findings: [] }));\n`,
  );
  await chmod(kore, 0o755);
  const runner = join(workspace.root, "runner");
  await mkdir(runner);
  const output = join(workspace.root, "github-output");
  const result = runStep(runScript(JUDGE_STEP), workspace.root, {
    ...workflowEnv(workspace, output),
    CHANGED_APPS: "apps/lanes apps/undercurrent",
    SQUASH_DIR: squash,
    RUNNER_TEMP: runner,
    KORE: kore,
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    "One Identity-test line names a test of one app. When the pull request changes code in more than one published app, make one pull request for each app.",
  );
});
