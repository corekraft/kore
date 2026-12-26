import { beforeEach, expect, test, vi } from "vitest";
import type { ChartDeliveryValues } from "../config/index.js";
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

test("kore-config-delivery is handed externalGatewayAdmission when the delivery values carry it, so its AppProject admits the admission constraint kind", () => {
  expect(
    deliveryArgs({ ...delivery, externalGatewayAdmission: true }).slice(-2),
  ).toEqual(["--set", "externalGatewayAdmission=true"]);
});

test("kore-config-delivery is handed externalGatewayIssuer when the delivery values name it, so the chart names its ClusterIssuer", () => {
  expect(
    helmUpgradeArgs(
      {
        ...fakeRepository({
          features: { "external-gateway-static-listener": true },
        }),
        chartDelivery: {
          ...delivery,
          externalGatewayIssuer: "letsencrypt-production",
        },
      },
      fakeComponent({ name: "kore-config-delivery" }),
    ).slice(-2),
  ).toEqual(["--set-string", "externalGatewayIssuer=letsencrypt-production"]);
});

test("kore-config-delivery is handed no externalGatewayAdmission while the delivery values omit it, so the AppProject is unchanged", () => {
  expect(deliveryArgs(delivery).join(" ")).not.toContain(
    "externalGatewayAdmission",
  );
});
