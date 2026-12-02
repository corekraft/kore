// Reads the platform's app-images workflow and runs one of its step scripts under bash in a temporary
// directory, with stub commands on PATH, so a spec observes a step's refusal rather than reading it.
// Shared by app-images-workflow.spec.ts and app-images-workflow-platform.spec.ts (#1565).

import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nodeFileSystem } from "../../src/runtime/index.js";
import { cleanGitEnv } from "../../src/testing/index.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const WORKFLOW = join(repo, ".github/workflows/app-images.yml");

export const text = (): Promise<string> => nodeFileSystem.readFile(WORKFLOW);

// The run script of one named step, with its indentation removed. A step's script is the contract under
// test, so the refusal cases execute exactly the text the workflow runs.
function stepScript(body: string, name: string): string {
  const lines = body.split("\n");
  const start = lines.indexOf(`      - name: ${name}`);
  if (start < 0) {
    throw new Error(`the workflow has no step named "${name}"`);
  }
  const next = lines.findIndex(
    (line, index) => index > start && line.startsWith("      - name:"),
  );
  const end = next < 0 ? lines.length : next;
  const run = lines.findIndex(
    (line, index) => index > start && index < end && line === "        run: |",
  );
  if (run < 0) {
    throw new Error(`the step "${name}" has no run script`);
  }
  const script: string[] = [];
  for (const line of lines.slice(run + 1, end)) {
    if (line !== "" && !line.startsWith("          ")) {
      break;
    }
    script.push(line.slice(10));
  }
  return script.join("\n");
}

const roots: string[] = [];

/** Removes every temporary directory a step run made; each spec calls it after each case. */
export function removeStepRoots(): void {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
}

export interface StepRun {
  readonly status: number | null;
  readonly stderr: string;
  readonly root: string;
}

// Runs one step's script under bash. Each stub is a shell script placed first on PATH, so the workflow's
// own docker, mise, cosign and curl calls reach the stub, and a stub that records a call leaves a trace in
// root.
export function runStep(
  body: string,
  name: string,
  options: {
    readonly env: (root: string) => Record<string, string>;
    readonly stubs?: Record<string, string>;
    readonly setup?: (root: string) => void;
  },
): StepRun {
  const root = mkdtempSync(join(tmpdir(), "app-images-step-"));
  roots.push(root);
  const bin = join(root, "bin");
  mkdirSync(bin);
  for (const [command, script] of Object.entries(options.stubs ?? {})) {
    const path = join(bin, command);
    writeFileSync(path, `#!/usr/bin/env bash\n${script}\n`);
    chmodSync(path, 0o755);
  }
  options.setup?.(root);
  const scriptPath = join(root, "step.sh");
  writeFileSync(scriptPath, stepScript(body, name));
  const env = cleanGitEnv({
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    HOME: root,
    RUNNER_TEMP: root,
    GITHUB_ENV: join(root, "github-env"),
    ...options.env(root),
  });
  const result = spawnSync("bash", [scriptPath], {
    cwd: root,
    encoding: "utf8",
    env,
  });
  return { status: result.status, stderr: result.stderr, root };
}
