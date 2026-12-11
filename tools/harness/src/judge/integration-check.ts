import type { FileSystem } from "../runtime/index.js";
import type { Check } from "./checks.js";
import { localFlagOn } from "./self-change-flag.js";

export const INTEGRATION_JOB = "integration";

export const INTEGRATION_CHECK_FLAG = "judge-integration-check";

export function integrationGateOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  return localFlagOn(fs, root, INTEGRATION_CHECK_FLAG);
}

export function withIntegration(ci: Check, integration: Check): Check {
  if (ci.result !== "pass") {
    return ci;
  }
  return integration.result === "pass" ? ci : integration;
}
