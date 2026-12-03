import { alertContactPoint } from "./alert-email.js";
import type { Environment } from "./types.js";

const alertLabel = "grafana_alert";
const alertLabelValue = "1";
const alertNamespace = "observability";
const alertFolder = "/etc/grafana/provisioning/alerting";
const alertReloadUrl =
  "http://localhost:3000/api/admin/provisioning/alerting/reload";

export function alertForwardingHelmArgs(
  environment: Pick<Environment, "alertEmail" | "features">,
  component: string,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  if (
    component !== "grafana" ||
    alertContactPoint(environment, env) === undefined
  ) {
    return [];
  }
  return [
    "--set-json",
    `sidecar.alerts=${JSON.stringify({
      enabled: true,
      label: alertLabel,
      labelValue: alertLabelValue,
      resource: "configmap",
      searchNamespace: alertNamespace,
      folder: alertFolder,
      reloadURL: alertReloadUrl,
    })}`,
  ];
}
