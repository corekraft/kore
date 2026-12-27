import { beforeEach, expect, test, vi } from "vitest";
import { CommandError } from "../runtime/index.js";
import {
  refuseRemovedPrimaryDatabase,
  refuseUnacceptedDatabases,
} from "./golden-path-delivery-database-claims.js";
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
const images = {
  "static-frontend": { image: "ghcr.io/o/fe", digest: "sha256:1" },
  "kotlin-bff": { image: "ghcr.io/o/bff", digest: "sha256:2" },
};
const entry = {
  name: "auth-db",
  version: 17,
  size: "1Gi",
  retentionPolicy: "Retain",
};
const spec = "infra/environments/local/services/auth.json";
const deliveryComponent = fakeComponent({ name: "kore-golden-path-delivery" });
const tenancy = {
  ...fakeRepository(),
  goldenPathDelivery: {
    repoURL: "https://github.com/corekraft/kore.git",
    revision,
    environment: "local",
    templateImages: images,
    ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
    signin: { issuerUri: "https://issuer" },
    bffSharedSession: true,
    serviceDatabases: true,
    suborgTenancy: true,
  },
};

function committed(databases?: object[]) {
  vi.mocked(git).mockImplementation(async (_repository, _runner, args) => {
    if (args[0] === "ls-tree") {
      return args.at(-1) === "infra/environments/local/services/"
        ? `${spec}\ninfra/environments/local/services/auth.release.json`
        : "infra/services/legacy.yaml";
    }
    if (args[1] !== `${revision}:${spec}`) {
      throw new Error(`unexpected read of ${args[1]}`);
    }
    return JSON.stringify({
      kind: "Service",
      metadata: { name: "auth" },
      spec: {
        organization: "shop",
        ...(databases === undefined ? {} : { databases }),
      },
    });
  });
}

function applied(namespace: string) {
  return fakeRunner(() =>
    JSON.stringify({
      items: [
        {
          metadata: {
            name: "auth-db",
            namespace,
            annotations: {
              "argocd.argoproj.io/sync-options": "Prune=false,Delete=false",
            },
          },
        },
      ],
    }),
  );
}

beforeEach(() => {
  vi.mocked(git).mockReset();
});

test("with suborg tenancy on, the databases of the environment's spec files are rendered by the workload chart, and no release file is read", async () => {
  committed([entry]);
  const { runner, run } = fakeRunner();
  await refuseUnacceptedDatabases(tenancy, runner, revision, images);
  expect(run).toHaveBeenCalledExactlyOnceWith(
    "helm",
    [
      "template",
      "golden-path-workload",
      "/repo/infra/charts/golden-path-workload",
      "--set-string",
      "service=auth",
      "--set-string",
      "frontend.image=ghcr.io/o/fe@sha256:1",
      "--set-string",
      "bff.image=ghcr.io/o/bff@sha256:2",
      "--set-string",
      "ingress.host=auth.shop.kore.internal",
      "--set-string",
      "ingress.gatewayClassName=istio",
      "--set",
      "signin.enabled=true",
      "--set-string",
      "signin.issuerUri=https://issuer",
      "--set",
      "bffSharedSession=true",
      "--set-json",
      `databases=${JSON.stringify([entry])}`,
    ],
    { capture: true },
  );
});

test("with suborg tenancy on, a database the chart refuses stops delivery and names the spec file of the environment", async () => {
  committed([entry]);
  const { runner, run } = fakeRunner();
  run.mockImplementation(async (command, args) => {
    throw new CommandError(command, args, {
      stdout: "",
      stderr: "databases entry is refused\n",
      code: 1,
    });
  });
  await expect(
    refuseUnacceptedDatabases(tenancy, runner, revision, images),
  ).rejects.toThrow(`${spec}: the workload chart does not accept`);
});

test("with suborg tenancy on, removing the entry of a primary database applied in the suborg namespace is refused", async () => {
  committed();
  const { runner } = applied("shop");
  await expect(
    refuseRemovedPrimaryDatabase(tenancy, runner, deliveryComponent),
  ).rejects.toThrow(`${spec}: the primary database auth-db in shop is applied`);
});

test("with suborg tenancy on, an applied primary database that the spec file still lists is accepted", async () => {
  committed([entry]);
  const { runner } = applied("shop");
  await expect(
    refuseRemovedPrimaryDatabase(tenancy, runner, deliveryComponent),
  ).resolves.toBeUndefined();
});
