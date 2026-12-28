import { beforeEach, expect, test, vi } from "vitest";
import { applicationImageArgs } from "../config/index.js";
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
  registeredServiceHelmArgs: vi.fn(),
  probeAlertHelmArgs: vi.fn(() => []),
  probeTargetHelmArgs: vi.fn(() => []),
  registryConsumers: ["oci-registry", "kore-image-policy"],
  registryHelmArgs: vi.fn(),
}));
vi.mock("./patches.js");

beforeEach(configAnswers);

test("a release takes the application image arguments for its own name, from the same repository, last", () => {
  const repository = fakeRepository();
  vi.mocked(applicationImageArgs).mockReturnValue([
    "--set-json",
    "applicationImages=[]",
  ]);
  const component = fakeComponent({ name: "kore-image-policy" });
  expect(helmUpgradeArgs(repository, component).slice(-2)).toEqual([
    "--set-json",
    "applicationImages=[]",
  ]);
  expect(vi.mocked(applicationImageArgs).mock.calls).toEqual([
    [repository, "kore-image-policy"],
  ]);
});
