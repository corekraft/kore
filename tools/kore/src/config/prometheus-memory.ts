import { featureEnabled, platformPortalFlag } from "./features.js";
import type { Environment } from "./types.js";

const portalPrometheusMemory = "2Gi";

export function prometheusPortalHelmArgs(
  environment: Pick<Environment, "features">,
  component: string,
): string[] {
  if (
    component !== "prometheus" ||
    !featureEnabled(environment, platformPortalFlag)
  ) {
    return [];
  }
  return [
    "--set",
    `server.resources.requests.memory=${portalPrometheusMemory}`,
    "--set",
    `server.resources.limits.memory=${portalPrometheusMemory}`,
  ];
}
