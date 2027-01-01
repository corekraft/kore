import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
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

export function jobIds(body: string): string[] {
  const lines = body.split("\n");
  const start = lines.indexOf("jobs:");
  return lines.slice(start + 1).flatMap((line) => {
    const id = /^ {2}([a-z][\w-]*):$/.exec(line)?.[1];
    return id === undefined ? [] : [id];
  });
}

export function jobText(body: string, id: string): string {
  const lines = body.split("\n");
  const start = lines.indexOf(`  ${id}:`);
  if (start < 0) {
    throw new Error(`the workflow has no job named "${id}"`);
  }
  const next = lines.findIndex(
    (line, index) => index > start && /^ {2}[a-z][\w-]*:$/.test(line),
  );
  return lines.slice(start, next < 0 ? lines.length : next).join("\n");
}

export function permissionsOf(job: string): string[] {
  const lines = job.split("\n");
  const start = lines.indexOf("    permissions:");
  if (start < 0) {
    return [];
  }
  const scopes: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith("      ")) {
      break;
    }
    scopes.push(line.trim());
  }
  return scopes;
}

export function stepScript(body: string, name: string): string {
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

export function removeStepRoots(): void {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
}

export interface StepRun {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly root: string;
}

export function runStep(
  body: string,
  name: string,
  options: {
    readonly env: (root: string) => Record<string, string>;
    readonly stubs?: Record<string, string>;
    readonly setup?: (root: string) => void;
    readonly cwd?: (root: string) => string;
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
    cwd: options.cwd?.(root) ?? root,
    encoding: "utf8",
    env,
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    root,
  };
}

export function summaryOf(result: StepRun): string {
  return readFileSync(join(result.root, "summary"), "utf8");
}

export function outputOf(result: StepRun): string {
  return readFileSync(join(result.root, "output"), "utf8");
}

export function callsOf(result: StepRun): string[] {
  return readFileSync(join(result.root, "calls"), "utf8")
    .split("\n")
    .filter((line) => line !== "");
}
