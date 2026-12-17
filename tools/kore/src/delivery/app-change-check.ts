import { safetyPatternFailures, type EvalInput } from "./app-eval.js";
import type { AppSource } from "./app-source.js";
import {
  plaintextFailures,
  type PlaintextScanInput,
} from "./plaintext-scan.js";

export interface AppChangeInput {
  identitySource: NonNullable<EvalInput["identitySource"]>;
  plaintextScan?: PlaintextScanInput | undefined;
}

export interface AppChangeReport {
  verdict: "pass" | "fail";
  failures: string[];
}

export async function checkAppChange(
  source: AppSource,
  input: AppChangeInput,
): Promise<AppChangeReport> {
  const pattern = await safetyPatternFailures(source, {
    identitySource: input.identitySource,
  });
  const plaintext =
    input.plaintextScan === undefined
      ? []
      : await plaintextFailures(source, input.plaintextScan);
  const failures = [...pattern, ...plaintext];
  return { verdict: failures.length === 0 ? "pass" : "fail", failures };
}
