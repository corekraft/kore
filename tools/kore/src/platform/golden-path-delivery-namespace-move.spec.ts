import { beforeEach, expect, test, vi } from "vitest";
import { CommandError } from "../runtime/index.js";
import {
  claimsKeptThroughSync,
  serviceRecords,
  type Claim,
  type ServiceRecord,
} from "./golden-path-delivery-database-claims.js";
import { refuseMovedServiceNamespace } from "./golden-path-delivery-namespace-move.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("./golden-path-delivery-database-claims.js", () => ({
  serviceRecords: vi.fn(),
  claimsKeptThroughSync: vi.fn(),
}));

const revision = "a".repeat(40);
const deliveryComponent = fakeComponent({ name: "kore-golden-path-delivery" });
const partOf = "app.kubernetes.io/part-of";

function delivering(suborgTenancy: boolean, suborgFlag = suborgTenancy) {
  return {
    ...fakeRepository({ features: { "suborg-tenancy": suborgFlag } }),
    goldenPathDelivery: {
      repoURL: "https://github.com/corekraft/kore.git",
      revision,
      environment: "local",
      templateImages: {},
      ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
      bffSharedSession: true,
      serviceDatabases: true,
      suborgTenancy,
    },
  };
}

function record(name: string, organization: string): ServiceRecord {
  return {
    file: `infra/services/${name}.yaml`,
    name,
    databases: undefined,
    migration: undefined,
    organization,
  };
}

function committed(records: ServiceRecord[]) {
  vi.mocked(serviceRecords).mockResolvedValue(records);
}

function keptClaims(claims: Claim[]) {
  vi.mocked(claimsKeptThroughSync).mockResolvedValue(claims);
}

function resource(service: string, namespace: string) {
  return {
    metadata: {
      name: service,
      namespace,
      labels: { [partOf]: service },
    },
  };
}

function claim(name: string, namespace: string, service?: string): Claim {
  return {
    metadata: {
      name,
      namespace,
      ...(service === undefined ? {} : { labels: { [partOf]: service } }),
      annotations: {
        "argocd.argoproj.io/sync-options": "Prune=false,Delete=false",
      },
    },
  };
}

function cluster(resources: object[] = []) {
  return fakeRunner(() => JSON.stringify({ items: resources }));
}

function unreadable(stderr: string) {
  const fake = fakeRunner();
  fake.run.mockImplementation(async (command, args) => {
    throw new CommandError(command, args, { stdout: "", stderr, code: 1 });
  });
  return fake;
}

beforeEach(() => {
  committed([]);
  keptClaims([]);
});

test("with suborg-tenancy on, a record that moves a service into a suborg is refused while its resources stay in the old namespace, naming the service, the namespace and the fix", async () => {
  committed([record("auth", "canary")]);
  const { runner } = cluster([resource("auth", "auth--local")]);
  const outcome = refuseMovedServiceNamespace(
    delivering(true),
    runner,
    deliveryComponent,
  );
  await expect(outcome).rejects.toThrow("infra/services/auth.yaml");
  await expect(outcome).rejects.toThrow("service auth");
  await expect(outcome).rejects.toThrow("auth--local");
  await expect(outcome).rejects.toThrow("canary");
  await expect(outcome).rejects.toThrow("kore moves and deletes nothing");
});

test("with suborg-tenancy on and the delivery's suborgTenancy off, a service still in <service>--<environment> is accepted, because the chart places it there", async () => {
  committed([record("auth", "canary")]);
  const { runner } = cluster([resource("auth", "auth--local")]);
  await expect(
    refuseMovedServiceNamespace(
      delivering(false, true),
      runner,
      deliveryComponent,
    ),
  ).resolves.toBeUndefined();
});

test("with suborg-tenancy on, a primary database claim named <service>-db left in the old namespace refuses the move", async () => {
  committed([record("auth", "canary")]);
  keptClaims([claim("auth-db", "auth--local")]);
  const { runner } = cluster();
  await expect(
    refuseMovedServiceNamespace(delivering(true), runner, deliveryComponent),
  ).rejects.toThrow("a database claim in auth--local");
});

test("with suborg-tenancy on, a claim that is not the primary database but whose part-of label names the service also refuses the move", async () => {
  committed([record("auth", "canary")]);
  keptClaims([claim("auth-cache", "auth--local", "auth")]);
  const { runner } = cluster();
  await expect(
    refuseMovedServiceNamespace(delivering(true), runner, deliveryComponent),
  ).rejects.toThrow("a database claim in auth--local");
});

test("a claim whose part-of label names another service does not refuse this service's move", async () => {
  committed([record("auth", "canary")]);
  keptClaims([claim("billing-cache", "auth--local", "billing")]);
  const { runner } = cluster();
  await expect(
    refuseMovedServiceNamespace(delivering(true), runner, deliveryComponent),
  ).resolves.toBeUndefined();
});

test("with suborg-tenancy on, a platform record places its service in the platform namespace, so a service still in <service>--<env> is refused", async () => {
  committed([record("auth", "platform")]);
  const { runner } = cluster([resource("auth", "auth--local")]);
  await expect(
    refuseMovedServiceNamespace(delivering(true), runner, deliveryComponent),
  ).rejects.toThrow("would place it in platform");
});

test("with suborg-tenancy on, a platform record whose service already runs in the platform namespace is accepted", async () => {
  committed([record("auth", "platform")]);
  const { runner } = cluster([resource("auth", "platform")]);
  await expect(
    refuseMovedServiceNamespace(delivering(true), runner, deliveryComponent),
  ).resolves.toBeUndefined();
});

test("with suborg-tenancy on, a record that moves a service back from a suborg to platform is refused while its resources stay in the suborg", async () => {
  committed([record("auth", "platform")]);
  const { runner } = cluster([resource("auth", "canary")]);
  await expect(
    refuseMovedServiceNamespace(delivering(true), runner, deliveryComponent),
  ).rejects.toThrow("would place it in platform");
});

test("with suborg-tenancy turned off after a move, the service is refused while its resources stay in the suborg the record still names", async () => {
  committed([record("auth", "canary")]);
  const { runner } = cluster([resource("auth", "canary")]);
  await expect(
    refuseMovedServiceNamespace(delivering(false), runner, deliveryComponent),
  ).rejects.toThrow("auth--local");
});

test("a service already in its own namespace is accepted, with suborg-tenancy on or off", async () => {
  committed([record("auth", "canary")]);
  const on = cluster([resource("auth", "canary")]);
  await expect(
    refuseMovedServiceNamespace(delivering(true), on.runner, deliveryComponent),
  ).resolves.toBeUndefined();
  const off = cluster([resource("auth", "auth--local")]);
  await expect(
    refuseMovedServiceNamespace(
      delivering(false),
      off.runner,
      deliveryComponent,
    ),
  ).resolves.toBeUndefined();
});

test("with suborg-tenancy on, a preview in <suborg>--preview is not a moved service, so its resources and claims are not counted", async () => {
  committed([record("auth", "canary")]);
  keptClaims([claim("auth-db", "canary--preview")]);
  const { runner } = cluster([resource("auth", "canary--preview")]);
  await expect(
    refuseMovedServiceNamespace(delivering(true), runner, deliveryComponent),
  ).resolves.toBeUndefined();
});

test("with suborg-tenancy off, a preview in <suborg>--preview next to the service's own namespace is not counted as a moved service", async () => {
  committed([record("auth", "canary")]);
  const { runner } = cluster([
    resource("auth", "auth--local"),
    resource("auth", "canary--preview"),
  ]);
  await expect(
    refuseMovedServiceNamespace(delivering(false), runner, deliveryComponent),
  ).resolves.toBeUndefined();
});

test("with suborg-tenancy off and no earlier move, the cluster is read and nothing is refused, as on main", async () => {
  committed([record("auth", "platform")]);
  const { runner, run } = cluster([resource("auth", "auth--local")]);
  await expect(
    refuseMovedServiceNamespace(delivering(false), runner, deliveryComponent),
  ).resolves.toBeUndefined();
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    [
      "--context",
      "k3d-kore-local",
      "get",
      "deployments.apps,services,serviceaccounts",
      "--all-namespaces",
      "--selector",
      "app.kubernetes.io/part-of",
      "--output",
      "json",
    ],
    { capture: true },
  );
});

test("when the resources of the old namespace cannot be read, the apply stops and names the context and the reason", async () => {
  committed([record("auth", "canary")]);
  const { runner } = unreadable("Unable to connect to the server");
  const outcome = refuseMovedServiceNamespace(
    delivering(true),
    runner,
    deliveryComponent,
  );
  await expect(outcome).rejects.toThrow("k3d-kore-local");
  await expect(outcome).rejects.toThrow("Unable to connect to the server");
});

test("the same unreadable cluster stops the apply with suborg-tenancy off too, so a move earlier than this flag state is never missed", async () => {
  committed([record("auth", "platform")]);
  const { runner } = unreadable("Unable to connect to the server");
  await expect(
    refuseMovedServiceNamespace(delivering(false), runner, deliveryComponent),
  ).rejects.toThrow("k3d-kore-local");
});

test("another component is not checked", async () => {
  committed([record("auth", "canary")]);
  const { runner, run } = cluster([resource("auth", "auth--local")]);
  await refuseMovedServiceNamespace(
    delivering(true),
    runner,
    fakeComponent({ name: "kore-platform-config" }),
  );
  expect(run).not.toHaveBeenCalled();
});
