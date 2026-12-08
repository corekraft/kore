import { beforeEach, expect, test, vi } from "vitest";
import { CommandError } from "../runtime/index.js";
import { git } from "./kore-repository.js";
import { refuseMovedServiceNamespace } from "./golden-path-delivery-namespace-move.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("../config/index.js", () => ({
  serviceRegistrationsDirectory: "infra/services",
  featureEnabled: (
    environment: { features?: Record<string, unknown> },
    flag: string,
  ) => environment.features?.[flag] === true,
}));
vi.mock("./kore-repository.js");

const revision = "a".repeat(40);
const deliveryComponent = fakeComponent({ name: "kore-golden-path-delivery" });
const keep = "Prune=false,Delete=false";

function delivering(suborgTenancy: boolean) {
  return {
    ...fakeRepository({ features: { "suborg-tenancy": suborgTenancy } }),
    goldenPathDelivery: {
      repoURL: "https://github.com/corekraft/kore.git",
      revision,
      environment: "local",
      templateImages: {},
      ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
      bffSharedSession: true,
      serviceDatabases: true,
    },
  };
}

function committed(records: Record<string, object>) {
  vi.mocked(git).mockImplementation(async (_repository, _runner, args) => {
    if (args[0] === "ls-tree") {
      return Object.keys(records)
        .map((name) => `infra/services/${name}.yaml`)
        .join("\n");
    }
    const name = /infra\/services\/(.*)\.yaml$/.exec(args[1]!)![1]!;
    return JSON.stringify({
      kind: "Service",
      metadata: { name },
      spec: records[name],
    });
  });
}

function resource(service: string, namespace: string) {
  return {
    metadata: {
      name: service,
      namespace,
      labels: { "app.kubernetes.io/part-of": service },
    },
  };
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

function cluster(resources: object[] = [], claims: object[] = []) {
  return fakeRunner((_command, args) =>
    JSON.stringify({
      items: args.includes("postgresqlinstances.platform.kore.dev")
        ? claims
        : resources,
    }),
  );
}

function unreadable(stderr: string) {
  const fake = fakeRunner();
  fake.run.mockImplementation(async (command, args) => {
    if (args.includes("deployments.apps,services,serviceaccounts")) {
      throw new CommandError(command, args, { stdout: "", stderr, code: 1 });
    }
    return { stdout: JSON.stringify({ items: [] }), stderr: "", code: 0 };
  });
  return fake;
}

beforeEach(() => {
  vi.mocked(git).mockReset();
});

test("with suborg-tenancy on, a record that moves a service into a suborg is refused while its resources stay in the old namespace, naming the service, the namespace and the fix", async () => {
  committed({ auth: { organization: "canary" } });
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

test("with suborg-tenancy on, a database claim left in the old namespace also refuses the move", async () => {
  committed({ auth: { organization: "canary" } });
  const { runner } = cluster([], [claim("auth-db", "auth--local")]);
  await expect(
    refuseMovedServiceNamespace(delivering(true), runner, deliveryComponent),
  ).rejects.toThrow("a database claim in auth--local");
});

test("with suborg-tenancy on, a record that moves a service back from a suborg to platform is refused while its resources stay in the suborg", async () => {
  committed({ auth: { organization: "platform" } });
  const { runner } = cluster([resource("auth", "canary")]);
  await expect(
    refuseMovedServiceNamespace(delivering(true), runner, deliveryComponent),
  ).rejects.toThrow("auth--local");
});

test("with suborg-tenancy turned off after a move, the service is refused while its resources stay in the suborg the record still names", async () => {
  committed({ auth: { organization: "canary" } });
  const { runner } = cluster([resource("auth", "canary")]);
  await expect(
    refuseMovedServiceNamespace(delivering(false), runner, deliveryComponent),
  ).rejects.toThrow("auth--local");
});

test("a service already in its own namespace is accepted, with suborg-tenancy on or off", async () => {
  committed({ auth: { organization: "canary" } });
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

test("with suborg-tenancy off and no earlier move, the cluster is read and nothing is refused, as on main", async () => {
  committed({ auth: {} });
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
  committed({ auth: { organization: "canary" } });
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
  committed({ auth: {} });
  const { runner } = unreadable("Unable to connect to the server");
  await expect(
    refuseMovedServiceNamespace(delivering(false), runner, deliveryComponent),
  ).rejects.toThrow("k3d-kore-local");
});

test("another component is not checked", async () => {
  committed({ auth: { organization: "canary" } });
  const { runner, run } = cluster([resource("auth", "auth--local")]);
  await refuseMovedServiceNamespace(
    delivering(true),
    runner,
    fakeComponent({ name: "kore-platform-config" }),
  );
  expect(run).not.toHaveBeenCalled();
});
