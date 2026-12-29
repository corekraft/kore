import { beforeEach, expect, test, vi } from "vitest";
import {
  enabledComponents,
  featureEnabled,
  releaseOwner,
  type Repository,
} from "../config/index.js";
import {
  applyRegistryPullSecret,
  koreManagesRegistryAuth,
  loadRegistryCredential,
} from "../images/index.js";
import {
  serviceRecords,
  type ServiceRecord,
} from "./golden-path-delivery-database-claims.js";
import { excludedServiceValues } from "./golden-path-delivery-excluded-services.js";
import { applyGoldenPathPullSecrets } from "./golden-path-pull-secrets.js";
import { pollUntil, ReadinessTimeout } from "./readiness-poll.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../images/index.js");
vi.mock("./golden-path-delivery-database-claims.js");
vi.mock("./golden-path-delivery-excluded-services.js");
vi.mock("./readiness-poll.js");

const credential = {
  username: "kore-read",
  password: "registry-read-password",
};

function delivering(
  features: Record<string, boolean>,
  golden: Record<string, unknown> = {},
  locked: string[] = [],
): Repository {
  return {
    ...fakeRepository({
      features: { "platform-argocd-delivery": true, ...features },
    }),
    applicationImages: locked.map((service) => ({
      service,
      file: "",
      digests: [],
    })),
    goldenPathDelivery: {
      revision: "a".repeat(40),
      environment: "local",
      ...golden,
    },
  } as unknown as Repository;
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

function serves(...records: ServiceRecord[]): void {
  vi.mocked(serviceRecords).mockResolvedValue(records);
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
  vi.mocked(pollUntil).mockImplementation(async (_timeout, probe) => {
    await probe();
  });
  vi.mocked(enabledComponents).mockReturnValue([
    fakeComponent({ name: "kore-golden-path-delivery", timeout: "7m" }),
  ]);
  vi.mocked(featureEnabled).mockImplementation(
    (environment, flag) =>
      (environment.features as Record<string, unknown> | undefined)?.[flag] ===
      true,
  );
  vi.mocked(releaseOwner).mockImplementation((environment, component) =>
    component.owner === "argocd" &&
    (environment.features as Record<string, unknown> | undefined)?.[
      "platform-argocd-delivery"
    ] === true
      ? "argocd"
      : "kore",
  );
  vi.mocked(excludedServiceValues).mockResolvedValue({});
  serves(record("orders"));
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

test("does nothing while platform-argocd-delivery is off, so it reads no record and calls no kubectl", async () => {
  const { runner, run } = fakeRunner();
  await applyGoldenPathPullSecrets(
    delivering({ "platform-argocd-delivery": false, "app-delivery": true }),
    runner,
  );
  expect(serviceRecords).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
  expect(applyRegistryPullSecret).not.toHaveBeenCalled();
});

test("does nothing with an external registry, so it applies no secret", async () => {
  vi.mocked(koreManagesRegistryAuth).mockReturnValue(false);
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }),
    fakeRunner().runner,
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
  serves(record("orders"), record("billing"));
  await applyGoldenPathPullSecrets(
    delivering({ "golden-path-app-images": true }, {}, ["orders"]),
    fakeRunner().runner,
  );
  expect(appliedTo()).toEqual(["orders--local"]);
});

test.each([
  [
    "names <service>--<environment> when suborg tenancy is off",
    {},
    record("orders"),
    "orders--local",
  ],
  [
    "names the record organization when suborg tenancy is on",
    { suborgTenancy: true },
    record("orders"),
    "acme",
  ],
  [
    "names platform for a platform record when suborg tenancy is on",
    { suborgTenancy: true },
    record("portal", "platform"),
    "platform",
  ],
])("%s", async (_title, golden, service, namespace) => {
  serves(service);
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }, golden),
    fakeRunner().runner,
  );
  expect(appliedTo()).toEqual([namespace]);
});

test.each([
  ["undercurrent", "undercurrentDelivery"],
  ["flag-service", "flagServiceDelivery"],
])(
  "keeps the %s record only while %s is on, because its namespace is never created otherwise",
  async (service, flag) => {
    serves(record(service, "kore"));
    await applyGoldenPathPullSecrets(
      delivering({ "app-delivery": true }, { [flag]: false }),
      fakeRunner().runner,
    );
    expect(appliedTo()).toEqual([]);
    await applyGoldenPathPullSecrets(
      delivering({ "app-delivery": true }, { [flag]: true }),
      fakeRunner().runner,
    );
    expect(appliedTo()).toEqual([`${service}--local`]);
  },
);

test("drops the undercurrent record when undercurrentDelivery is unset on the golden values", async () => {
  serves(record("undercurrent", "kore"));
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }),
    fakeRunner().runner,
  );
  expect(appliedTo()).toEqual([]);
});

test("keeps a held lanes record out of the namespace wait, because its namespace is never created while lanes-delivery is off", async () => {
  serves(record("lanes", "platform"));
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }, { heldServices: ["lanes"] }),
    fakeRunner().runner,
  );
  expect(appliedTo()).toEqual([]);
});

test("waits for the lanes record namespace when lanes is not held, so a delivered record still gets its pull secret", async () => {
  serves(record("lanes", "platform"));
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }, {}),
    fakeRunner().runner,
  );
  expect(appliedTo()).not.toEqual([]);
});

test("does nothing when the Argo CD delivery is off, even with app-delivery on, so it calls no kubectl", async () => {
  const { runner, run } = fakeRunner();
  await applyGoldenPathPullSecrets(
    delivering({ "platform-argocd-delivery": false, "app-delivery": true }),
    runner,
  );
  expect(releaseOwner).toHaveBeenCalledWith(expect.anything(), {
    owner: "argocd",
  });
  expect(serviceRecords).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
  expect(applyRegistryPullSecret).not.toHaveBeenCalled();
});

test("waits for each namespace for the catalog timeout, then applies the read secret, reading the credential once", async () => {
  serves(record("orders"), record("billing"));
  const { runner } = fakeRunner();
  const repository = delivering({ "app-delivery": true });
  await applyGoldenPathPullSecrets(repository, runner);
  expect(pollUntil).toHaveBeenCalledWith("7m", expect.any(Function));
  expect(loadRegistryCredential).toHaveBeenCalledTimes(1);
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
  vi.mocked(pollUntil).mockRejectedValueOnce(new ReadinessTimeout("not found"));
  await expect(
    applyGoldenPathPullSecrets(
      delivering({ "app-delivery": true }),
      fakeRunner().runner,
    ),
  ).rejects.toThrow(
    "namespace orders--local did not appear in k3d-kore-local within 7m; run kore platform up --env local again",
  );
  expect(applyRegistryPullSecret).not.toHaveBeenCalled();
});

test("stops when the golden-path delivery component is not enabled, because kore has no wait time for its namespaces", async () => {
  vi.mocked(enabledComponents).mockReturnValue([]);
  await expect(
    applyGoldenPathPullSecrets(
      delivering({ "app-delivery": true }),
      fakeRunner().runner,
    ),
  ).rejects.toThrow("kore-golden-path-delivery is not enabled in local");
  expect(applyRegistryPullSecret).not.toHaveBeenCalled();
});

test("adds no namespace wait for a record the environment excludes, so the wait never times out on it", async () => {
  vi.mocked(excludedServiceValues).mockResolvedValue({
    excludedServices: ["delivery-probe"],
  });
  serves(record("orders"), record("delivery-probe"));
  const { runner } = fakeRunner();
  const repository = delivering({ "app-delivery": true });
  await applyGoldenPathPullSecrets(repository, runner);
  expect(excludedServiceValues).toHaveBeenCalledWith(
    repository,
    runner,
    "a".repeat(40),
  );
  expect(appliedTo()).toEqual(["orders--local"]);
  expect(pollUntil).toHaveBeenCalledTimes(1);
});

test("still waits for the namespace of a record the environment delivers while another is excluded", async () => {
  vi.mocked(excludedServiceValues).mockResolvedValue({
    excludedServices: ["delivery-probe"],
  });
  serves(record("orders"), record("billing"), record("delivery-probe"));
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }),
    fakeRunner().runner,
  );
  expect(appliedTo()).toEqual(["orders--local", "billing--local"]);
});

test("waits for every record while the environment excludes none, as it did before the record filter", async () => {
  vi.mocked(excludedServiceValues).mockResolvedValue({});
  serves(record("orders"), record("delivery-probe"));
  await applyGoldenPathPullSecrets(
    delivering({ "app-delivery": true }),
    fakeRunner().runner,
  );
  expect(appliedTo()).toEqual(["orders--local", "delivery-probe--local"]);
});
