import { beforeEach, expect, test, vi } from "vitest";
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
  expandVersions: vi.fn(),
  featureHelmArgs: vi.fn(),
  gatewayClassName: vi.fn(),
  noMatchPolicy: vi.fn(),
  platformHelmArgs: vi.fn(),
  suborgDeliveryArgs: vi.fn(),
  applicationImageArgs: vi.fn(),
  registryConsumers: ["oci-registry", "kore-image-policy"],
  registeredServiceHelmArgs: vi.fn(),
  probeAlertHelmArgs: vi.fn(() => []),
  probeTargetHelmArgs: vi.fn(() => []),
  registryHelmArgs: vi.fn(),
}));
vi.mock("./patches.js");

const repository = fakeRepository();

beforeEach(configAnswers);

test("force-conflicts is passed only for a release that takes over co-owned fields", () => {
  const takeover = fakeComponent({
    helm: { forceConflicts: true, reason: "controller co-owns fields" },
  });
  expect(helmUpgradeArgs(repository, takeover)).toContain("--force-conflicts");
  expect(helmUpgradeArgs(repository, fakeComponent())).not.toContain(
    "--force-conflicts",
  );
});

test("take-ownership is passed only for a release that adopts objects an earlier manifest apply created", () => {
  const adopting = fakeComponent({
    helm: { forceConflicts: true, takeOwnership: true, reason: "adopts" },
  });
  expect(helmUpgradeArgs(repository, adopting)).toContain("--take-ownership");
  expect(helmUpgradeArgs(repository, fakeComponent())).not.toContain(
    "--take-ownership",
  );
});
