import { beforeEach, expect, test, vi } from "vitest";
import { enabledComponents, featureEnabled } from "../config/index.js";
import {
  applyRegistryPullSecret,
  koreManagesRegistryAuth,
  loadRegistryCredential,
} from "../images/index.js";
import {
  serviceRecords,
  type ServiceRecord,
} from "./golden-path-delivery-database-claims.js";
import { applyGoldenPathPullSecrets } from "./golden-path-pull-secrets.js";
import { pollUntil, ReadinessTimeout } from "./readiness-poll.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  enabledComponents: vi.fn(),
  featureEnabled: vi.fn(),
}));
vi.mock("../images/index.js", () => ({
  applyRegistryPullSecret: vi.fn(),
  koreManagesRegistryAuth: vi.fn(),
  loadRegistryCredential: vi.fn(),
}));
vi.mock("./golden-path-delivery-database-claims.js", () => ({
  serviceRecords: vi.fn(),
}));
vi.mock("./readiness-poll.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./readiness-poll.js")>()),
  pollUntil: vi.fn(),
}));

const credential = {
  username: "kore-read",
  password: "registry-read-password",
};

function delivering(
  features: Record<string, boolean>,
  golden: { suborgTenancy?: true; undercurrentDelivery?: true } = {},
  locked: string[] = [],
) {
  return {
    ...fakeRepository({ features }),
    applicationImages: locked.map((service) => ({
      service,
      file: `infra/services/${service}.yaml`,
      digests: [],
    })),
    goldenPathDelivery: {
      repoURL: "https://github.com/corekraft/kore.git",
      revision: "a".repeat(40),
      environment: "local",
      templateImages: {},
      ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
      bffSharedSession: true,
      serviceDatabases: true,
      ...golden,
    },
  };
}

function record(name: string, organization = "acme"): ServiceRecord {
  return {
    file: `infra/services/${name}.yaml`,
    name,
    organization,
    databases: undefined,
    migration: undefined,
  };
}

function appliedTo(): unknown[] {
  return vi
    .mocked(applyRegistryPullSecret)
    .mock.calls.map(([, , namespace]) => namespace);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(koreManagesRegistryAuth).mockReturnValue(true);
  vi.mocked(loadRegistryCredential).mockResolvedValue(credential);
  vi.mocked(serviceRecords).mockResolvedValue([record("orders")]);
  vi.mocked(pollUntil).mockImplementation(async (_timeout, probe) => {
    await probe();
  });
  vi.mocked(enabledComponents).mockReturnValue([
    fakeComponent({ name: "kore-golden-path-delivery", timeout: "5m" }),
  ]);
  vi.mocked(featureEnabled).mockImplementation(
    (environment, flag) =>
      (environment.features as Record<string, unknown> | undefined)?.[flag] ===
      true,
  );
});

test("does nothing without a golden-path delivery, so it reads no record and calls no kubectl", async () => {
  const { runner, run } = fakeRunner();
  await applyGoldenPathPullSecrets(
    fakeRepository({ features: { "app-delivery": true } }),
    runner,
  );
  expect(serviceRecords).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("does nothing with an external registry, so it applies no secret", async () => {
  vi.mocked(koreManagesRegistryAuth).mockReturnValue(false);
  const { runner } = fakeRunner();
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }),
    runner,
  );
  expect(applyRegistryPullSecret).not.toHaveBeenCalled();
});

test("does nothing while neither app-delivery nor golden-path-app-images is on, so it reads no record", async () => {
  const { runner, run } = fakeRunner();
  await applyGoldenPathPullSecrets(delivering({}), runner);
  expect(serviceRecords).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("with only golden-path-app-images on, applies the secret only to a service with a locked app image", async () => {
  vi.mocked(serviceRecords).mockResolvedValue([
    record("orders"),
    record("billing"),
  ]);
  const { runner } = fakeRunner();
  await applyGoldenPathPullSecrets(
    delivering({ "golden-path-app-images": true }, {}, ["orders"]),
    runner,
  );
  expect(appliedTo()).toEqual(["orders--local"]);
});

test("names <service>--<environment> when suborg tenancy is off", async () => {
  const { runner } = fakeRunner();
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }),
    runner,
  );
  expect(appliedTo()).toEqual(["orders--local"]);
});

test("names the record organization when suborg tenancy is on", async () => {
  const { runner } = fakeRunner();
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }, { suborgTenancy: true }),
    runner,
  );
  expect(appliedTo()).toEqual(["acme"]);
});

test("names platform for a platform record when suborg tenancy is on", async () => {
  vi.mocked(serviceRecords).mockResolvedValue([record("portal", "platform")]);
  const { runner } = fakeRunner();
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }, { suborgTenancy: true }),
    runner,
  );
  expect(appliedTo()).toEqual(["platform"]);
});

test("keeps the undercurrent record only while undercurrent delivery is on, because the delivery creates no namespace for it otherwise", async () => {
  vi.mocked(serviceRecords).mockResolvedValue([record("undercurrent", "kore")]);
  const { runner } = fakeRunner();
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }),
    runner,
  );
  expect(appliedTo()).toEqual([]);
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }, { undercurrentDelivery: true }),
    runner,
  );
  expect(appliedTo()).toEqual(["undercurrent--local"]);
});

test("waits for each namespace, then applies the read secret, reading the credential once", async () => {
  vi.mocked(serviceRecords).mockResolvedValue([
    record("orders"),
    record("billing"),
  ]);
  const { runner } = fakeRunner();
  const repository = delivering({ "app-delivery": true });
  await applyGoldenPathPullSecrets(repository, runner);
  expect(pollUntil).toHaveBeenCalledWith("5m", expect.any(Function));
  expect(loadRegistryCredential).toHaveBeenCalledTimes(1);
  expect(loadRegistryCredential).toHaveBeenCalledWith(
    repository,
    runner,
    "read",
  );
  expect(applyRegistryPullSecret).toHaveBeenCalledWith(
    repository,
    runner,
    "orders--local",
    credential,
  );
  expect(vi.mocked(pollUntil).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(applyRegistryPullSecret).mock.invocationCallOrder[0] ?? 0,
  );
});

test("stops with the namespace named when it never appears, so no secret is applied to it", async () => {
  vi.mocked(pollUntil).mockRejectedValueOnce(
    new ReadinessTimeout('namespaces "orders--local" not found'),
  );
  const { runner } = fakeRunner();
  await expect(
    applyGoldenPathPullSecrets(delivering({ "app-delivery": true }), runner),
  ).rejects.toThrow(
    "namespace orders--local did not appear in k3d-kore-local within 5m; run kore platform up --env local again",
  );
  expect(applyRegistryPullSecret).not.toHaveBeenCalled();
});

test("stops when the golden-path delivery component is not enabled, because kore has no wait time for its namespaces", async () => {
  vi.mocked(enabledComponents).mockReturnValue([]);
  const { runner } = fakeRunner();
  await expect(
    applyGoldenPathPullSecrets(delivering({ "app-delivery": true }), runner),
  ).rejects.toThrow("kore-golden-path-delivery is not enabled in local");
  expect(applyRegistryPullSecret).not.toHaveBeenCalled();
});
