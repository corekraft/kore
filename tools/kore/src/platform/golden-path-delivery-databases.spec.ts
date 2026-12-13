import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  keycloakHostname,
  platformPlan,
} from "../config/index.js";
import { withLockedApplicationImages } from "./golden-path-delivery-app-lock.js";
import { refuseUnacceptedDatabases } from "./golden-path-delivery-database-claims.js";
import { composeGoldenPathDelivery } from "./golden-path-delivery.js";
import { git, koreRepositoryURL } from "./kore-repository.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("node:fs/promises");
vi.mock("./golden-path-delivery-app-references.js");
vi.mock("./golden-path-delivery-app-lock.js");
vi.mock("./golden-path-delivery-database-claims.js");
vi.mock("./golden-path-delivery-app-migrations.js");
vi.mock("./golden-path-delivery-excluded-services.js");
vi.mock("./kore-repository.js");
vi.mock("../config/index.js", () => ({
  appDeliveryFlag: "app-delivery",
  featureEnabled: vi.fn(() => false),
  recordOrganizationHostFlag: "record-organization-host",
  autoscalingFlag: "autoscaling-defaults",
  goldenPathAppImagesFlag: "golden-path-app-images",
  goldenPathDatabasesFlag: "golden-path-databases",
  organizationServiceApisFlag: "platform-organization-service-apis",
  suborgImagePolicyFlag: "suborg-image-policy",
  platformArgocdDeliveryFlag: "platform-argocd-delivery",
  platformPortalFlag: "platform-portal",
  committedEnvironment: vi.fn(),
  gatewayClassName: vi.fn(),
  helmInstalledComponents: vi.fn(),
  keycloakHostname: vi.fn(),
  platformPlan: vi.fn(),
}));

const sha = "a".repeat(40);
const digest = (c: string) => `sha256:${c.repeat(64)}`;
const base = fakeRepository();
const repository = {
  ...base,
  environment: {
    ...base.environment,
    platform: { domain: "kore.internal", organizationId: "platform" },
    gateway: { namespace: "g", name: "g", port: 8443 },
  },
};
const lock = {
  entries: {
    "static-frontend": { image: "ghcr.io/o/fe", digest: digest("1") },
    "kotlin-bff": { image: "ghcr.io/o/bff", digest: digest("2") },
  },
};

function compose(on: boolean, runner = fakeRunner().runner) {
  return composeGoldenPathDelivery(
    {
      ...repository,
      environment: {
        ...repository.environment,
        features: { "golden-path-databases": on },
      },
    },
    runner,
    "template.lock.json",
  );
}

beforeEach(() => {
  vi.mocked(withLockedApplicationImages).mockImplementation(
    async (repo) => repo,
  );
  vi.mocked(git).mockResolvedValue(sha);
  vi.mocked(koreRepositoryURL).mockResolvedValue(
    "https://github.com/corekraft/kore.git",
  );
  vi.mocked(refuseUnacceptedDatabases).mockReset();
  vi.mocked(helmInstalledComponents).mockReturnValue([
    fakeComponent({ name: "kore-golden-path-delivery" }),
  ]);
  vi.mocked(gatewayClassName).mockReturnValue("agentgateway");
  vi.mocked(keycloakHostname).mockReturnValue("keycloak.kore.internal");
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(lock));
});

test("with golden-path-databases on the values carry serviceDatabases, so the sync passes each record's databases to its workload", async () => {
  const composed = await compose(true);
  expect(composed.goldenPathDelivery?.serviceDatabases).toBe(true);
});

test("with golden-path-databases off the values carry no serviceDatabases, so the flag-off Application is unchanged", async () => {
  const composed = await compose(false);
  expect(composed.goldenPathDelivery).not.toHaveProperty("serviceDatabases");
});

test("with the flag on, the records at the delivered revision are checked against the workload chart with the lock's images", async () => {
  const { runner } = fakeRunner();
  await compose(true, runner);
  expect(refuseUnacceptedDatabases).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ root: "/repo" }),
    runner,
    sha,
    lock.entries,
    false,
  );
});

test("with the flag on, a refused record stops composition, so nothing is applied", async () => {
  vi.mocked(refuseUnacceptedDatabases).mockRejectedValue(
    new Error("infra/services/auth.yaml: refused"),
  );
  await expect(compose(true)).rejects.toThrow("infra/services/auth.yaml");
});

test("with the flag off, no record's databases are checked, so the flag-off up is unchanged", async () => {
  await compose(false);
  expect(refuseUnacceptedDatabases).not.toHaveBeenCalled();
});
