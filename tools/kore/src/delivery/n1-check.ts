import { CommandError, type Runner, type RunResult } from "../runtime/index.js";

export interface N1Inputs {
  runner: Runner;
  dir: string;
  baseEnv: NodeJS.ProcessEnv;
  apply?: string | undefined;
  previousSuite?: string | undefined;
  databaseUrl?: string | undefined;
  result?: string | undefined;
}

const REDACTED = "<redacted>";

export async function n1Check(inputs: N1Inputs | undefined): Promise<string[]> {
  if (inputs?.result !== undefined) {
    return resultFailures(inputs.result);
  }
  const { apply, previousSuite, databaseUrl } = inputs ?? {};
  const missing = [
    apply === undefined ? "--n1-apply" : undefined,
    previousSuite === undefined ? "--n1-previous-suite" : undefined,
    databaseUrl === undefined ? "KORE_EVAL_SCRATCH_DATABASE_URL" : undefined,
  ].filter((name): name is string => name !== undefined);
  if (
    inputs === undefined ||
    apply === undefined ||
    previousSuite === undefined ||
    databaseUrl === undefined
  ) {
    return [
      `the N-1 check needs --n1-apply <executable>, --n1-previous-suite <executable> and KORE_EVAL_SCRATCH_DATABASE_URL; missing: ${missing.join(", ")}`,
    ];
  }
  const steps: [string, string][] = [
    ["applying the new migrations", apply],
    ["the previous release's suite", previousSuite],
  ];
  for (const [label, command] of steps) {
    const failure = await runStep(inputs, command, label, databaseUrl);
    if (failure !== undefined) {
      return [failure];
    }
  }
  return [];
}

function resultFailures(result: string): string[] {
  return result === "success"
    ? []
    : [
        `N-1 check: the n1 job ended with "${result}", not "success", so nothing is signed. Open the n1 job's log, fix what it names, then rerun the workflow`,
      ];
}

async function runStep(
  inputs: N1Inputs,
  command: string,
  label: string,
  databaseUrl: string,
): Promise<string | undefined> {
  try {
    await inputs.runner.run(command, [], {
      cwd: inputs.dir,
      env: { ...inputs.baseEnv, DATABASE_URL: databaseUrl },
    });
    return undefined;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    return `N-1 check: ${label} failed (exit ${error.result.code}): ${output(error.result, databaseUrl)}`;
  }
}

function output(result: RunResult, databaseUrl: string): string {
  const text = result.stderr.trim() || result.stdout.trim() || "no output";
  return text.split(databaseUrl).join(REDACTED);
}
