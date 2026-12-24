import { featureEnabled } from "./features.js";
import type { Environment } from "./types.js";

export function backupAlertDataSourceHelmArgs(
  environment: Pick<Environment, "features">,
  component: string,
): string[] {
  if (
    component !== "grafana" ||
    !featureEnabled(environment, "database-backups") ||
    featureEnabled(environment, "observability-query-data")
  ) {
    return [];
  }
  return [
    "--set-json",
    `sidecar.datasources=${JSON.stringify({
      enabled: true,
      label: "grafana_datasource",
      labelValue: "1",
      resource: "configmap",
      searchNamespace: "observability",
    })}`,
    "--set-json",
    "rbac.namespaced=true",
  ];
}
