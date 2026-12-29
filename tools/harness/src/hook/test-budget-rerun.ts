import type { CliDeps } from "../runtime/index.js";
import { UNIT_SHARD_ENV } from "./test-budget-config.js";
import type { BudgetReport } from "./test-budget-reporter.js";

type SpecResult = BudgetReport["files"][number];
type TestResult = SpecResult["tests"][number];

type Rerun =
  | { kind: "passed"; ms: number }
  | { kind: "failed"; ms: number }
  | { kind: "unreadable" };

interface SlowTest {
  spec: SpecResult;
  file: string;
  test: TestResult;
}

export const TEST_MS = 100;
const RERUN_LIMIT = 5;
const ADVICE =
  "mock what it imports and drop real timers and processes, so it tests one unit alone";

interface VitestResult {
  ancestorTitles?: string[];
  title?: string;
  duration?: number;
}

interface VitestReport {
  testResults?: { assertionResults?: VitestResult[] }[];
}

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function rerunEnv(env: CliDeps["env"]): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && entry[0] !== UNIT_SHARD_ENV,
    ),
  );
}

const nameOf = (result: VitestResult) =>
  [...(result.ancestorTitles ?? []), result.title].join(" > ");

function durationOf(text: string, name: string): number | undefined {
  try {
    const report = JSON.parse(text) as VitestReport;
    const test = report.testResults
      ?.flatMap((file) => file.assertionResults ?? [])
      .find((result) => nameOf(result) === name);
    return typeof test?.duration === "number" ? test.duration : undefined;
  } catch {
    return undefined;
  }
}

async function rerunTest(
  deps: CliDeps,
  dir: string,
  { spec, test }: SlowTest,
): Promise<Rerun> {
  const output = `${dir}/test-results/budget-rerun.json`;
  await deps.fs.remove(output);
  const run = await deps.runner.run(
    "npx",
    [
      "vitest",
      "run",
      spec.name.slice(dir.length + 1),
      "-t",
      escapeRegex(test.name),
      "--reporter=json",
      `--outputFile=${output}`,
    ],
    { cwd: dir, env: rerunEnv(deps.env) },
  );
  let text: string;
  try {
    text = await deps.fs.readFile(output);
  } catch {
    return { kind: "unreadable" };
  }
  const ms = durationOf(text, test.name);
  if (ms === undefined) {
    return { kind: "unreadable" };
  }
  return run.code === 0 && ms <= TEST_MS
    ? { kind: "passed", ms }
    : { kind: "failed", ms };
}

function messagesOf(
  { file, test }: SlowTest,
  rerun: Rerun | undefined,
): { problem?: string; warning?: string } {
  const over = `${Math.round(test.ms)} ms, ${Math.round(test.ms - TEST_MS)} ms over the ${TEST_MS} ms test budget`;
  if (rerun?.kind === "passed") {
    return {
      warning: `test-budget: ${file} > ${test.name} took ${over}, but its rerun took ${Math.round(rerun.ms)} ms, so it passes on rerun`,
    };
  }
  if (rerun?.kind === "failed") {
    return {
      problem: `test-budget: ${file} > ${test.name} took ${over}, and its rerun took ${Math.round(rerun.ms)} ms; ${ADVICE}`,
    };
  }
  if (rerun === undefined) {
    return {
      problem: `test-budget: ${file} > ${test.name} took ${over}; not rerun, because only the five slowest slow tests are rerun; ${ADVICE} (ADR 0098)`,
    };
  }
  return {
    problem: `test-budget: ${file} > ${test.name} took ${over}; its rerun left no readable time; check npx vitest runs in the package`,
  };
}

export async function rerunSlow(
  deps: CliDeps,
  root: string,
  packageDir: string,
  specs: SpecResult[],
  converted: (spec: SpecResult) => Promise<boolean>,
): Promise<{ problems: string[]; warnings: string[] }> {
  const dir = `${root}/${packageDir}`;
  const slow: SlowTest[] = [];
  for (const spec of specs) {
    if (await converted(spec)) {
      for (const test of spec.tests.filter((t) => t.ms > TEST_MS)) {
        slow.push({ spec, file: spec.name.slice(root.length + 1), test });
      }
    }
  }
  const chosen = new Set(
    [...slow].sort((a, b) => b.test.ms - a.test.ms).slice(0, RERUN_LIMIT),
  );
  const problems: string[] = [];
  const warnings: string[] = [];
  for (const entry of slow) {
    const rerun = chosen.has(entry)
      ? await rerunTest(deps, dir, entry)
      : undefined;
    const { problem, warning } = messagesOf(entry, rerun);
    if (problem !== undefined) {
      problems.push(problem);
    }
    if (warning !== undefined) {
      warnings.push(warning);
    }
  }
  return { problems, warnings };
}
