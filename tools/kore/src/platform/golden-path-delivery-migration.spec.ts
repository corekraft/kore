import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  keycloakHostname,
  platformPlan,
  registryPlan,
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
  backupRequestHookFlag: "backup-request-hook",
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
  registryPlan: vi.fn(),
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
const allOn = {
  "golden-path-databases": true,
  "app-delivery": true,
  "database-backups": true,
  "backup-request-hook": true,
};

function compose(features: Record<string, boolean>) {
  return composeGoldenPathDelivery(
    {
      ...repository,
      environment: { ...repository.environment, features },
    },
    fakeRunner().runner,
    "template.lock.json",
  );
}

beforeEach(() => {
  vi.mocked(withLockedApplicationImages).mockImplementation(
    async (repo) => repo,
  );
  vi.mocked(refuseUnacceptedDatabases).mockReset();
  vi.mocked(git).mockResolvedValue(sha);
  vi.mocked(koreRepositoryURL).mockResolvedValue(
    "https://github.com/corekraft/kore.git",
  );
  vi.mocked(helmInstalledComponents).mockReturnValue([
    fakeComponent({ name: "kore-golden-path-delivery" }),
  ]);
  vi.mocked(gatewayClassName).mockReturnValue("agentgateway");
  vi.mocked(keycloakHostname).mockReturnValue("keycloak.kore.internal");
  vi.mocked(registryPlan).mockReturnValue({
    address: "registry.kore.internal:5000",
    host: "registry.kore.internal",
    port: "5000",
  });
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(lock));
});

test("with golden-path-databases, app-delivery, database-backups and backup-request-hook all on, the values carry migrationHook, so the sync passes each record's migration to its workload", async () => {
  const composed = await compose(allOn);
  expect(composed.goldenPathDelivery?.migrationHook).toBe(true);
});

test.each(Object.keys(allOn))(
  "with %s off the values carry no migrationHook, so the sync passes no migration value",
  async (flag) => {
    const composed = await compose({ ...allOn, [flag]: false });
    expect(composed.goldenPathDelivery).not.toHaveProperty("migrationHook");
  },
);

test("with every flag off the values carry no migrationHook, so the flag-off ApplicationSet is unchanged", async () => {
  const composed = await compose({});
  expect(composed.goldenPathDelivery).not.toHaveProperty("migrationHook");
});

test("with all four flags on, the records are checked with the migration hook on, so a record's migration is refused before anything is applied", async () => {
  await compose(allOn);
  expect(refuseUnacceptedDatabases).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ root: "/repo" }),
    expect.anything(),
    sha,
    lock.entries,
    true,
  );
});

test("with backup-request-hook off and the other three on, the values carry no migrationHook and the records are checked with the migration hook off", async () => {
  const composed = await compose({ ...allOn, "backup-request-hook": false });
  expect(composed.goldenPathDelivery).not.toHaveProperty("migrationHook");
  expect(refuseUnacceptedDatabases).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ root: "/repo" }),
    expect.anything(),
    sha,
    lock.entries,
    false,
  );
});

test("with database-backups off, the records are checked with the migration hook off", async () => {
  await compose({ ...allOn, "database-backups": false });
  expect(refuseUnacceptedDatabases).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ root: "/repo" }),
    expect.anything(),
    sha,
    lock.entries,
    false,
  );
});
