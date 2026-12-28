import { beforeEach, expect, test, vi } from "vitest";
import { chartArchiveTarget } from "./chart-archive.js";
import { helmTemplateArgs, helmUpgradeArgs } from "./helm.js";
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
vi.mock("./chart-archive.js");

const repository = fakeRepository();
const component = fakeComponent();

beforeEach(() => {
  configAnswers();
  vi.mocked(chartArchiveTarget).mockReturnValue(undefined);
});

test("the template of a component with a verified archive reads the archive and names no registry", () => {
  vi.mocked(chartArchiveTarget).mockReturnValue("/repo/charts/reference.tgz");
  expect(helmTemplateArgs(repository, component)).toEqual([
    "template",
    "reference",
    "/repo/charts/reference.tgz",
    "--namespace",
    "reference",
    "--include-crds",
    "--version",
    "1.2.3",
  ]);
  expect(chartArchiveTarget).toHaveBeenCalledWith(
    repository,
    component,
    "1.2.3",
  );
});

test("the template of a component with no archive reads its registry", () => {
  expect(helmTemplateArgs(repository, component)[2]).toBe(
    "oci://registry.example/charts",
  );
});

test("an archive that fails its check stops the template and is never replaced by the registry", () => {
  vi.mocked(chartArchiveTarget).mockImplementation(() => {
    throw new Error("The archive has the wrong sha256.");
  });
  expect(() => helmTemplateArgs(repository, component)).toThrow(
    "The archive has the wrong sha256.",
  );
});

test("the install of a component with an archive still reads its registry, so a running cluster is unchanged", () => {
  vi.mocked(chartArchiveTarget).mockReturnValue("/repo/charts/reference.tgz");
  expect(helmUpgradeArgs(repository, component)[3]).toBe(
    "oci://registry.example/charts",
  );
  expect(chartArchiveTarget).not.toHaveBeenCalled();
});
