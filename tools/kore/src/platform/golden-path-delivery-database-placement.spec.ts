import { beforeEach, expect, test, vi } from "vitest";
import { refuseRemovedPrimaryDatabase } from "./golden-path-delivery-database-claims.js";
import { git } from "./kore-repository.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  serviceRegistrationsDirectory: "infra/services",
  servicesDirectory: (environment: string) =>
    `infra/environments/${environment}/services`,
}));
vi.mock("./kore-repository.js");

const revision = "a".repeat(40);
const repository = fakeRepository();
const keep = "Prune=false,Delete=false";
const deliveryComponent = fakeComponent({ name: "kore-golden-path-delivery" });

function committed(records: Record<string, object>, suborgTenancy: boolean) {
  const directory = suborgTenancy
    ? "infra/environments/local/services"
    : "infra/services";
  const extension = suborgTenancy ? "json" : "yaml";
  vi.mocked(git).mockImplementation(async (_repository, _runner, args) => {
    if (args[0] === "ls-tree") {
      return Object.keys(records)
        .map((name) => `${directory}/${name}.${extension}`)
        .join("\n");
    }
    const name = /\/([^/]*)\.(yaml|json)$/.exec(args[1]!)![1]!;
    return JSON.stringify({
      kind: "Service",
      metadata: { name },
      spec: records[name],
    });
  });
}

function claim(name: string, namespace: string) {
  return {
    metadata: {
      name,
      namespace,
      annotations: { "argocd.argoproj.io/sync-options": keep },
    },
  };
}

function claims(...items: object[]) {
  return fakeRunner(() => JSON.stringify({ items }));
}

function delivering(suborgTenancy: boolean) {
  return {
    ...repository,
    goldenPathDelivery: {
      repoURL: "https://github.com/corekraft/kore.git",
      revision,
      environment: "local",
      templateImages: {},
      ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
      signin: { issuerUri: "https://issuer" },
      bffSharedSession: true,
      serviceDatabases: true,
      suborgTenancy,
    },
  };
}

beforeEach(() => {
  vi.mocked(git).mockReset();
});

test("with suborgTenancy off, a primary claim in the record's suborg namespace is an applied entry, so removing it is refused naming that namespace", async () => {
  committed({ auth: { organization: "canary" } }, false);
  const { runner } = claims(claim("auth-db", "canary"));
  await expect(
    refuseRemovedPrimaryDatabase(delivering(false), runner, deliveryComponent),
  ).rejects.toThrow("auth-db in canary");
});

test("with suborgTenancy on, a primary claim in the record's suborg namespace is the applied entry, so removing it is refused naming that namespace", async () => {
  committed({ auth: { organization: "canary" } }, true);
  const { runner } = claims(claim("auth-db", "canary"));
  await expect(
    refuseRemovedPrimaryDatabase(delivering(true), runner, deliveryComponent),
  ).rejects.toThrow("auth-db in canary");
});

test("with suborgTenancy on, a primary claim in <service>--<environment> is an applied entry, so removing it is refused naming that namespace", async () => {
  committed({ auth: { organization: "canary" } }, true);
  const { runner } = claims(claim("auth-db", "auth--local"));
  await expect(
    refuseRemovedPrimaryDatabase(delivering(true), runner, deliveryComponent),
  ).rejects.toThrow("auth-db in auth--local");
});
