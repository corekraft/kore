import { beforeEach, expect, test, vi } from "vitest";
import { backupAlertDataSourceHelmArgs } from "./backup-alert-datasource.js";
import { fakeEnvironment } from "./config-support.js";
import { featureEnabled } from "./features.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
}));

const environment = fakeEnvironment();

function flagsOn(...names: string[]): void {
  vi.mocked(featureEnabled).mockImplementation((_environment, name) =>
    names.includes(name),
  );
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
});

test("with database-backups off Grafana gets no data source sidecar, so its release is as before", () => {
  flagsOn();
  expect(backupAlertDataSourceHelmArgs(environment, "grafana")).toEqual([]);
  expect(featureEnabled).toHaveBeenCalledWith(environment, "database-backups");
});

test("with database-backups on Grafana loads the backup data source from the ConfigMaps labelled grafana_datasource=1 in observability, and no other component gets one", () => {
  flagsOn("database-backups");
  expect(backupAlertDataSourceHelmArgs(environment, "grafana")).toEqual([
    "--set-json",
    'sidecar.datasources={"enabled":true,"label":"grafana_datasource","labelValue":"1","resource":"configmap","searchNamespace":"observability"}',
    "--set-json",
    "rbac.namespaced=true",
  ]);
  expect(backupAlertDataSourceHelmArgs(environment, "prometheus")).toEqual([]);
});

test("with database-backups and observability-query-data both on Grafana gets no backup data source sidecar, because the rules read the shared data source", () => {
  flagsOn("database-backups", "observability-query-data");
  expect(backupAlertDataSourceHelmArgs(environment, "grafana")).toEqual([]);
});
