import { backstageStartupProbeFlag, featureEnabled } from "./features.js";
import type { Environment } from "./types.js";

export function startupProbeArgs(
  environment: Environment,
  component: string,
): string[] {
  return component === "kore-platform-backstage" &&
    featureEnabled(environment, backstageStartupProbeFlag)
    ? ["--set", "startupProbe=true"]
    : [];
}
