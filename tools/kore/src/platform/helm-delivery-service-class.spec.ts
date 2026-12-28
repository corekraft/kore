import { beforeEach, expect, test, vi } from "vitest";
import {
  databaseBackupsDeliveryArgs,
  type ChartDeliveryValues,
} from "../config/index.js";
import { helmUpgradeArgs } from "./helm.js";
import { configAnswers } from "./helm-support.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  absolute: vi.fn(),
  alertEmailHelmArgs: vi.fn(),
  alertForwardingHelmArgs: vi.fn(),
  componentValues: vi.fn(),
  componentVersion: vi.fn(),
  dashboardSidecarHelmArgs: vi.fn(),
  backupAlertDataSourceHelmArgs: vi.fn(),
  prometheusPortalHelmArgs: vi.fn(),
  keycloakOperatorProbeHelmArgs: vi.fn(),
  databaseBackupsDeliveryArgs: vi.fn(() => []),
  sealedSecretDeliveryArgs: vi.fn(() => []),
  databaseRoutesDeliveryArgs: vi.fn(() => []),
  expandVersions: vi.fn(),
  featureHelmArgs: vi.fn(),
  gatewayClassName: vi.fn(),
  noMatchPolicy: vi.fn(),
  platformHelmArgs: vi.fn(),
  suborgDeliveryArgs: vi.fn(),
  applicationImageArgs: vi.fn(),
  registeredServiceHelmArgs: vi.fn(),
  probeAlertHelmArgs: vi.fn(() => []),
  probeTargetHelmArgs: vi.fn(() => []),
  registryConsumers: ["oci-registry", "kore-image-policy"],
  registryHelmArgs: vi.fn(),
}));
vi.mock("./patches.js");

beforeEach(configAnswers);

const delivery: ChartDeliveryValues = {
  charts: {},
  namespaces: {},
  gatewayClassName: "istio",
  platformDomain: "kore.internal",
  platformHostname: "*.platform.kore.internal",
};

function deliveryArgs(chartDelivery: ChartDeliveryValues): string[] {
  return helmUpgradeArgs(
    { ...fakeRepository(), chartDelivery },
    fakeComponent({ name: "kore-config-delivery" }),
  );
}

test("kore-config-delivery is handed serviceClassInstances when the delivery values carry it, so the PostgreSQL API's Application takes it", () => {
  expect(
    deliveryArgs({ ...delivery, serviceClassInstances: true }).slice(-2),
  ).toEqual(["--set", "serviceClassInstances=true"]);
});

test("kore-config-delivery is handed no serviceClassInstances while the delivery values omit it, so the PostgreSQL Application carries no parameter", () => {
  expect(deliveryArgs(delivery).join(" ")).not.toContain(
    "serviceClassInstances",
  );
});

test("kore-config-delivery is handed databaseRoleSplit when the delivery values carry it, so the PostgreSQL API's Application takes it", () => {
  expect(
    deliveryArgs({ ...delivery, databaseRoleSplit: true }).slice(-2),
  ).toEqual(["--set", "databaseRoleSplit=true"]);
});

test("kore-config-delivery is handed no databaseRoleSplit while the delivery values omit it, so the PostgreSQL Application carries no parameter", () => {
  expect(deliveryArgs(delivery).join(" ")).not.toContain("databaseRoleSplit");
});

test("kore-config-delivery is handed the database-backups arguments the delivery values give, so the PostgreSQL API's and RBAC's Applications take it", () => {
  const values: ChartDeliveryValues = {
    ...delivery,
    databaseBackups: true,
    backupNamespaces: ["kore-backup"],
  };
  vi.mocked(databaseBackupsDeliveryArgs).mockReturnValueOnce([
    "--set",
    "databaseBackups=true",
  ]);
  expect(deliveryArgs(values).join(" ")).toContain(
    "--set databaseBackups=true",
  );
  expect(databaseBackupsDeliveryArgs).toHaveBeenCalledWith(values);
});

test("kore-config-delivery is handed no databaseBackups while the delivery values omit it, so the Applications carry no parameter", () => {
  expect(deliveryArgs(delivery).join(" ")).not.toContain("databaseBackups");
});
