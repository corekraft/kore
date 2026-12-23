import { spawnSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

interface Workflow {
  jobs: Record<string, { steps: { name: string; run?: string }[] }>;
}

function linesOfClaudeCode(dockerfile: string): string[] {
  return dockerfile
    .replace(/\\\n/g, " ")
    .split("\n")
    .filter((line) => /claude|anthropic|bypassPermissions/i.test(line));
}

async function repositoryFile(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function workflowSteps() {
  const workflow = parse(
    await repositoryFile(".github/workflows/agent-writer-image.yml"),
  ) as Workflow;
  return workflow.jobs["build-agent-writer-image"]?.steps ?? [];
}

async function refusalScript(): Promise<string> {
  const script = (await workflowSteps()).find((step) =>
    step.name.includes("holds Claude Code"),
  )?.run;
  expect(script, "the workflow has no step for Claude Code").toBeDefined();
  return script ?? "";
}

async function layerTar(temp: string, tar: string, paths: string[]) {
  const tree = join(temp, `${tar}.tree`);
  for (const path of paths) {
    await mkdir(dirname(join(tree, path)), { recursive: true });
    await writeFile(join(tree, path), "x");
  }
  const made = spawnSync("tar", [
    "-cf",
    join(temp, "layer-scan", tar),
    "-C",
    tree,
    ...(await readdir(tree)),
  ]);
  expect(made.status, String(made.stderr)).toBe(0);
}

async function refusal(layers: string[][], named = layers.length) {
  const temp = await mkdtemp(join(tmpdir(), "agent-writer-"));
  onTestFinished(() => rm(temp, { recursive: true, force: true }));
  await mkdir(join(temp, "layer-scan"));
  for (const [index, paths] of layers.entries()) {
    await layerTar(temp, `layer-${index}.tar`, paths);
  }
  const names = Array.from({ length: named }, (_, i) => `layer-${i}.tar`);
  await writeFile(
    join(temp, "layer-scan", "manifest.json"),
    JSON.stringify([{ Layers: names }]),
  );
  return spawnSync("bash", ["-c", await refusalScript()], {
    encoding: "utf8",
    env: {
      PATH: process.env["PATH"] ?? "",
      RUNNER_TEMP: temp,
      IMAGE: "registry.example/agent-writer",
      KORE_COMMIT: "a".repeat(40),
    },
  });
}

const CLEAN = ["usr/bin/git", "home/agent/.gitconfig"];

describe("the Claude Code lines of the agent-writer image", () => {
  test("names a line that installs Claude Code or accepts a prompt", () => {
    for (const line of [
      "RUN npm install --global @anthropic-ai/claude-code@1.0.0",
      "RUN curl -fsSL https://claude.ai/install.sh | bash",
      'RUN echo \'{"defaultMode":"bypassPermissions"}\' > settings.json',
    ]) {
      expect(linesOfClaudeCode(line), line).toHaveLength(1);
    }
    expect(linesOfClaudeCode("RUN mise install")).toEqual([]);
  });

  test("installs no Claude Code and writes no file that accepts a prompt", async () => {
    const text = await repositoryFile("images/agent-writer/Dockerfile");
    expect(linesOfClaudeCode(text)).toEqual([]);
  });
});

describe("the refusal of an agent-writer image that holds Claude Code", () => {
  test.each([
    "usr/lib/node_modules/@anthropic-ai/claude-code/cli.js",
    "home/agent/.local/bin/claude",
    "home/agent/.local/share/claude/versions/1.0.0",
    "home/agent/.claude/settings.json",
    "home/agent/.claude.json",
  ])("refuses a lower layer that holds %s and names it", async (path) => {
    const result = await refusal([[path], CLEAN]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(path);
    expect(result.stderr).toContain("nothing is pushed or signed");
  });

  test("runs after the secret scan and before the push", async () => {
    const steps = await workflowSteps();
    const at = (fragment: string): number =>
      steps.findIndex((step) => step.run?.includes(fragment));
    const own = steps.findIndex((s) => s.name.includes("holds Claude Code"));
    expect(at("--scanners secret")).toBeGreaterThan(-1);
    expect(own).toBeGreaterThan(at("--scanners secret"));
    expect(own).toBeLessThan(at("docker push"));
  });

  test("passes an image with no file of Claude Code", async () => {
    const result = await refusal([CLEAN, ["usr/share/claude-notes.txt"]]);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  test("refuses an image whose layer it cannot read", async () => {
    expect((await refusal([CLEAN], 2)).status).not.toBe(0);
  });

  test("refuses an image that names no layer", async () => {
    expect((await refusal([], 0)).status).not.toBe(0);
  });
});
