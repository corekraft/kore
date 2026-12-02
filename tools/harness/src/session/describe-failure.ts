import type { RunResult } from "../runtime/index.js";

export function describeFailure(result: RunResult): string {
  return (result.stderr || result.stdout).trim() || `exit code ${result.code}`;
}
