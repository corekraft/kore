import { fileURLToPath } from "node:url";
import type { CliDeps, RunResult } from "../runtime/index.js";

export function bundleFile(deps: CliDeps): string | undefined {
  return deps.bundleUrl === undefined
    ? undefined
    : fileURLToPath(deps.bundleUrl);
}

export function runRound(
  deps: CliDeps,
  bundle: string,
  args: readonly string[],
): Promise<RunResult> {
  return deps.runner.run(process.execPath, [bundle, ...args], {
    cwd: deps.cwd,
  });
}

export function parseEvery(
  value: string | boolean | undefined,
): { ms: number } | { error: string } | undefined {
  if (value === undefined) {
    return undefined;
  }
  return typeof value === "string" && /^[1-9]\d*$/.test(value)
    ? { ms: Number(value) * 1000 }
    : {
        error: `Invalid --every "${String(value)}". Use a whole number of seconds, such as 300.`,
      };
}
