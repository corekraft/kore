import { expect, test, vi } from "vitest";
import { backupAlertDataSourceHelmArgs } from "./backup-alert-datasource.js";
import { fakeEnvironment } from "./config-support.js";
import { featureEnabled } from "./features.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
}));

const environment = fakeEnvironment();

test("with database-backups off Grafana gets no data source sidecar, so its release is as before", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(backupAlertDataSourceHelmArgs(environment, "grafana")).toEqual([]);
  expect(featureEnabled).toHaveBeenCalledWith(environment, "database-backups");
});

test("with database-backups on Grafana loads the backup data source from the ConfigMaps labelled grafana_datasource=1 in observability, and no other component gets one", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(backupAlertDataSourceHelmArgs(environment, "grafana")).toEqual([
    "--set-json",
    'sidecar.datasources={"enabled":true,"label":"grafana_datasource","labelValue":"1","resource":"configmap","searchNamespace":"observability"}',
    "--set-json",
    "rbac.namespaced=true",
  ]);
  expect(backupAlertDataSourceHelmArgs(environment, "prometheus")).toEqual([]);
});
