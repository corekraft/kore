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
import { join } from "node:path";
import { cleanGitEnv } from "../../src/testing/index.js";
import { jobText, stepScript } from "./app-images-workflow-support.js";

const roots: string[] = [];

export function removeJobRoots(): void {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
}

export interface JobStepInfo {
  readonly name: string;
  readonly id: string | undefined;
}

export interface JobStepResult extends JobStepInfo {
  readonly ran: boolean;
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

export interface JobRun {
  readonly steps: readonly JobStepResult[];
  readonly status: number;
  readonly root: string;
}

interface ParsedStep extends JobStepInfo {
  readonly condition: string | undefined;
}

function parsedSteps(body: string, job: string): ParsedStep[] {
  const lines = jobText(body, job).split("\n");
  const steps: ParsedStep[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const name = /^ {6}- name: (.+)$/.exec(lines[index] ?? "")?.[1];
    if (name === undefined) {
      continue;
    }
    let next = lines.findIndex(
      (line, position) => position > index && /^ {6}- name: /.test(line),
    );
    if (next < 0) {
      next = lines.length;
    }
    const section = lines.slice(index, next);
    const field = (label: string): string | undefined =>
      section
        .map((line) => new RegExp(`^ {8}${label}: (.+)$`).exec(line)?.[1])
        .find((value) => value !== undefined);
    steps.push({
      name,
      id: field("id"),
      condition: field("if"),
    });
    index = next - 1;
  }
  return steps;
}

type Outputs = Map<string, Map<string, string>>;

function readOutputs(path: string | undefined): Map<string, string> {
  if (path === undefined) {
    return new Map();
  }
  let source: string;
  try {
    source = readFileSync(path, "utf8");
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === "ENOENT") {
      return new Map();
    }
    throw error;
  }
  const values = new Map<string, string>();
  for (const line of source.split("\n")) {
    const equals = line.indexOf("=");
    if (equals > 0) {
      values.set(line.slice(0, equals), line.slice(equals + 1));
    }
  }
  return values;
}

function quoteExpressionValue(value: string): string {
  return `'${value.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
}

function replaceStepOutputs(expression: string, outputs: Outputs): string {
  return expression.replace(
    /steps\.([A-Za-z0-9_-]+)\.outputs\.([A-Za-z0-9_-]+)/g,
    (_match, id: string, key: string) =>
      quoteExpressionValue(outputs.get(id)?.get(key) ?? ""),
  );
}

function splitExpression(source: string, separator: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let quote: string | undefined;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quote !== undefined) {
      if (char === "\\") {
        index += 1;
      } else if (char === quote) {
        quote = undefined;
      }
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (source.startsWith(separator, index)) {
      parts.push(source.slice(start, index));
      start = index + separator.length;
      index += separator.length - 1;
    }
  }
  parts.push(source.slice(start));
  return parts;
}

function unquote(source: string): string {
  const value = source.trim();
  if (
    (value.startsWith("'") && value.endsWith("'")) ||
    (value.startsWith('"') && value.endsWith('"'))
  ) {
    return value.slice(1, -1).replace(/\\(.)/g, (_match, char: string) => char);
  }
  return value;
}

function evaluateTerm(source: string): boolean {
  let term = source.trim();
  while (term.startsWith("(") && term.endsWith(")")) {
    term = term.slice(1, -1).trim();
  }
  if (term.startsWith("!")) {
    return !evaluateTerm(term.slice(1));
  }
  const comparison = /^(.*?)\s*(==|!=)\s*(.*)$/.exec(term);
  if (comparison !== null) {
    const left = unquote(comparison[1] ?? "");
    const right = unquote(comparison[3] ?? "");
    return comparison[2] === "==" ? left === right : left !== right;
  }
  return unquote(term) === "true";
}

function evaluateCondition(
  condition: string | undefined,
  context: {
    readonly success: boolean;
    readonly failure: boolean;
    readonly outputs: Outputs;
  },
): boolean {
  if (condition === undefined) {
    return context.success;
  }
  let expression = condition.trim();
  if (expression.startsWith("${{") && expression.endsWith("}}")) {
    expression = expression.slice(3, -2).trim();
  }
  const hasStatusCheck = /\b(?:success|failure|always|cancelled)\s*\(/.test(
    expression,
  );
  if (!hasStatusCheck && !context.success) {
    return false;
  }
  const withStatus = expression
    .replace(/!cancelled\(\)/g, "true")
    .replace(/\balways\(\)/g, "true")
    .replace(/\bsuccess\(\)/g, context.success ? "true" : "false")
    .replace(/\bfailure\(\)/g, context.failure ? "true" : "false")
    .replace(/\bcancelled\(\)/g, "false");
  const expanded = replaceStepOutputs(withStatus, context.outputs);
  return splitExpression(expanded, "||").some((disjunct) =>
    splitExpression(disjunct, "&&").every((term) => evaluateTerm(term)),
  );
}

function writeStubs(root: string, stubs: Record<string, string>): void {
  const bin = join(root, "bin");
  mkdirSync(bin, { recursive: true });
  for (const [command, script] of Object.entries(stubs)) {
    const path = join(bin, command);
    writeFileSync(path, `#!/usr/bin/env bash\n${script}\n`);
    chmodSync(path, 0o755);
  }
}

export function runJob(
  body: string,
  job: string,
  options: {
    readonly env: (root: string, step: JobStepInfo) => Record<string, string>;
    readonly stubs?: Record<string, string>;
    readonly setup?: (root: string) => void;
    readonly cwd?: (root: string) => string;
  },
): JobRun {
  const root = mkdtempSync(join(tmpdir(), "app-images-job-"));
  roots.push(root);
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeStubs(root, options.stubs ?? {});
  options.setup?.(root);
  const outputs: Outputs = new Map();
  const results: JobStepResult[] = [];
  let failed = false;
  const steps = parsedSteps(body, job);
  steps.forEach((step, index) => {
    const shouldRun = evaluateCondition(step.condition, {
      success: !failed,
      failure: failed,
      outputs,
    });
    const info: JobStepInfo = { name: step.name, id: step.id };
    if (!shouldRun) {
      results.push({
        ...info,
        ran: false,
        status: null,
        stdout: "",
        stderr: "",
      });
      return;
    }
    const scriptPath = join(root, `step-${index}.sh`);
    writeFileSync(scriptPath, stepScript(body, step.name));
    const env = cleanGitEnv({
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      HOME: root,
      RUNNER_TEMP: root,
      GITHUB_ENV: join(root, "github-env"),
      ...options.env(root, info),
    });
    const result = spawnSync("bash", [scriptPath], {
      cwd: options.cwd?.(root) ?? root,
      encoding: "utf8",
      env,
    });
    if (result.status !== 0) {
      failed = true;
    }
    if (step.id !== undefined) {
      outputs.set(step.id, readOutputs(env.GITHUB_OUTPUT));
    }
    results.push({
      ...info,
      ran: true,
      status: result.status,
      stdout: result.stdout,
      stderr: result.stderr,
    });
  });
  return { steps: results, status: failed ? 1 : 0, root };
}
