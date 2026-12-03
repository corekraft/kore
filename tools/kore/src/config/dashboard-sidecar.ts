import { featureEnabled, platformPortalFlag } from "./features.js";
import type { Environment } from "./types.js";

const dashboardLabel = "grafana_dashboard";
const dashboardLabelValue = "1";
const dashboardNamespace = "observability";

export function dashboardSidecarHelmArgs(
  environment: Pick<Environment, "features">,
  component: string,
): string[] {
  if (
    component !== "grafana" ||
    !featureEnabled(environment, platformPortalFlag)
  ) {
    return [];
  }
  return [
    "--set-json",
    `sidecar.dashboards=${JSON.stringify({
      enabled: true,
      label: dashboardLabel,
      labelValue: dashboardLabelValue,
      resource: "configmap",
      searchNamespace: dashboardNamespace,
    })}`,
    "--set-json",
    "rbac.namespaced=true",
  ];
}
