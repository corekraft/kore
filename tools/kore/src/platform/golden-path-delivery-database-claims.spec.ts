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
}));
vi.mock("./kore-repository.js");

const revision = "a".repeat(40);
const repository = fakeRepository();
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

function committed(records: Record<string, object | string>) {
  vi.mocked(git).mockImplementation(async (_repository, _runner, args) => {
    if (args[0] === "ls-tree") {
      return Object.keys(records)
        .map((name) => `infra/services/${name}.yaml`)
        .concat("infra/services/README.md")
        .filter(() => args[4] === "infra/services/")
        .join("\n");
    }
    const name = /infra\/services\/(.*)\.yaml$/.exec(args[1]!)![1]!;
    const spec = records[name]!;
    return typeof spec === "string"
      ? spec
      : JSON.stringify({ kind: "Service", metadata: { name }, spec });
  });
}

function chartRefusing(service: string) {
  const fake = fakeRunner();
  fake.run.mockImplementation(async (command, args) => {
    if (args.includes(`service=${service}`)) {
      throw new CommandError(command, args, {
        stdout: "",
        stderr: 'databases entry "reports" must be named "auth-db"\n',
        code: 1,
      });
    }
    return { stdout: "", stderr: "", code: 0 };
  });
  return fake;
}

beforeEach(() => {
  vi.mocked(git).mockReset();
});

test("each record that declares databases is rendered with them by the workload chart before anything is applied", async () => {
  committed({ auth: { databases: [entry] } });
  const { runner, run } = fakeRunner();
  await refuseUnacceptedDatabases(repository, runner, revision, images);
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
      "--set-json",
      `databases=${JSON.stringify([entry])}`,
    ],
    { capture: true },
  );
});

test("the records checked are the ones at the revision the sync applies", async () => {
  committed({ auth: { databases: [entry] } });
  const { runner } = fakeRunner();
  await refuseUnacceptedDatabases(repository, runner, revision, images);
  expect(git).toHaveBeenCalledWith(repository, runner, [
    "ls-tree",
    "--name-only",
    revision,
    "--",
    "infra/services/",
  ]);
  expect(git).toHaveBeenCalledWith(repository, runner, [
    "show",
    `${revision}:infra/services/auth.yaml`,
  ]);
});

test("a record with no databases is not rendered", async () => {
  committed({ auth: {}, probe: { databases: null } });
  const { runner, run } = fakeRunner();
  await refuseUnacceptedDatabases(repository, runner, revision, images);
  expect(run).not.toHaveBeenCalled();
});

test("an entry the chart refuses stops delivery, naming the record, the chart's reason and the fix", async () => {
  committed({
    auth: { databases: [{ ...entry, name: "reports" }] },
    shop: { databases: [{ ...entry, name: "shop-db" }] },
  });
  const { runner } = chartRefusing("auth");
  const outcome = refuseUnacceptedDatabases(
    repository,
    runner,
    revision,
    images,
  );
  await expect(outcome).rejects.toThrow("infra/services/auth.yaml");
  await expect(outcome).rejects.toThrow('must be named "auth-db"');
  await expect(outcome).rejects.toThrow("commit");
  await expect(outcome).rejects.not.toThrow("shop");
});

test("a failure that is not helm refusing the values is rethrown as it is", async () => {
  committed({ auth: { databases: [entry] } });
  const { runner, run } = fakeRunner();
  run.mockRejectedValue(new Error("spawn helm ENOENT"));
  await expect(
    refuseUnacceptedDatabases(repository, runner, revision, images),
  ).rejects.toThrow(/^spawn helm ENOENT$/);
});

test("a committed record with a YAML syntax fault is named", async () => {
  committed({ auth: "kind: Service\n  metadata: [\n" });
  const { runner } = fakeRunner();
  await expect(
    refuseUnacceptedDatabases(repository, runner, revision, images),
  ).rejects.toThrow("infra/services/auth.yaml");
});

const keep = "Prune=false,Delete=false";
const deliveryComponent = fakeComponent({ name: "kore-golden-path-delivery" });

function claim(name: string, namespace: string, syncOptions?: string) {
  return {
    metadata: {
      name,
      namespace,
      ...(syncOptions === undefined
        ? {}
        : { annotations: { "argocd.argoproj.io/sync-options": syncOptions } }),
    },
  };
}

const applied = claim("auth-db", "auth--local", keep);

function claims(...items: object[]) {
  return fakeRunner(() => JSON.stringify({ items }));
}

function delivering(values: {
  signin?: boolean;
  bffSharedSession?: boolean;
  serviceDatabases?: boolean;
}) {
  const {
    signin = true,
    bffSharedSession = true,
    serviceDatabases = true,
  } = values;
  return {
    ...repository,
    goldenPathDelivery: {
      repoURL: "https://github.com/corekraft/kore.git",
      revision,
      environment: "local",
      templateImages: images,
      ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
      ...(signin ? { signin: { issuerUri: "https://issuer" } } : {}),
      bffSharedSession,
      serviceDatabases,
    },
  };
}

test("removing an applied primary entry while sign-in and the shared session are on is refused, naming the record, the claim and the fix", async () => {
  committed({ auth: {} });
  const { runner } = claims(applied);
  const outcome = refuseRemovedPrimaryDatabase(
    delivering({}),
    runner,
    deliveryComponent,
  );
  await expect(outcome).rejects.toThrow("infra/services/auth.yaml");
  await expect(outcome).rejects.toThrow("auth-db in auth--local");
  await expect(outcome).rejects.toThrow("retention Delete");
  await expect(outcome).rejects.toThrow("golden-path-databases on");
});

test("keeping only a non-primary entry still removes the applied primary, so it is refused", async () => {
  committed({ auth: { databases: [{ ...entry, name: "auth-db-reports" }] } });
  const { runner } = claims(applied);
  await expect(
    refuseRemovedPrimaryDatabase(delivering({}), runner, deliveryComponent),
  ).rejects.toThrow("auth-db in auth--local");
});

test("a primary claim in the record's suborg namespace is an applied entry, so removing it is refused naming that namespace", async () => {
  committed({ auth: { organization: "canary" } });
  const { runner } = claims(claim("auth-db", "canary", keep));
  await expect(
    refuseRemovedPrimaryDatabase(delivering({}), runner, deliveryComponent),
  ).rejects.toThrow("auth-db in canary");
});

test("a record with no organization is a platform record, so an applied primary claim in the platform namespace does not match it and removing the record is not refused", async () => {
  committed({ auth: {} });
  const { runner } = claims(claim("auth-db", "platform", keep));
  await refuseRemovedPrimaryDatabase(delivering({}), runner, deliveryComponent);
});

test("turning golden-path-databases off removes every entry, so an applied primary is refused even though the record still lists it", async () => {
  committed({ auth: { databases: [entry] } });
  const { runner } = claims(applied);
  await expect(
    refuseRemovedPrimaryDatabase(
      delivering({ serviceDatabases: false }),
      runner,
      deliveryComponent,
    ),
  ).rejects.toThrow("auth-db in auth--local");
});

test("an applied primary entry that the delivery still passes is accepted, after reading the claims in the environment's context", async () => {
  committed({ auth: { databases: [entry] } });
  const { runner, run } = claims(applied);
  await refuseRemovedPrimaryDatabase(delivering({}), runner, deliveryComponent);
  expect(run).toHaveBeenCalledExactlyOnceWith(
    "kubectl",
    [
      "--context",
      "k3d-kore-local",
      "get",
      "postgresqlinstances.platform.kore.dev",
      "--all-namespaces",
      "--output",
      "json",
    ],
    { capture: true },
  );
});

test("a session claim without the entry's annotation, and a claim in another namespace, are not applied entries", async () => {
  committed({ auth: {} });
  const { runner } = claims(
    claim("auth-db", "auth--local"),
    claim("auth-db", "auth--preview", keep),
  );
  await expect(
    refuseRemovedPrimaryDatabase(delivering({}), runner, deliveryComponent),
  ).resolves.toBeUndefined();
});

test.each([
  ["sign-in", { signin: false }],
  ["the shared session", { bffSharedSession: false }],
])(
  "with %s off no session claim can take the name, so the cluster is not read",
  async (_name, values) => {
    const { runner, run } = claims(applied);
    await refuseRemovedPrimaryDatabase(
      delivering(values),
      runner,
      deliveryComponent,
    );
    expect(run).not.toHaveBeenCalled();
  },
);

test("another component is not checked", async () => {
  const { runner, run } = claims(applied);
  await refuseRemovedPrimaryDatabase(
    delivering({}),
    runner,
    fakeComponent({ name: "kore-platform-config" }),
  );
  expect(run).not.toHaveBeenCalled();
});

function failingKubectl(stderr: string) {
  const fake = fakeRunner();
  fake.run.mockImplementation(async (command, args) => {
    throw new CommandError(command, args, { stdout: "", stderr, code: 1 });
  });
  return fake;
}

test("a cluster with no PostgreSQL claim type yet has no applied entry", async () => {
  const { runner } = failingKubectl(
    'error: the server doesn\'t have a resource type "postgresqlinstances"',
  );
  await expect(
    refuseRemovedPrimaryDatabase(delivering({}), runner, deliveryComponent),
  ).resolves.toBeUndefined();
});

test("claims that cannot be read stop delivery, so a removal cannot slip past an unreadable cluster", async () => {
  const { runner } = failingKubectl("Unable to connect to the server");
  const outcome = refuseRemovedPrimaryDatabase(
    delivering({}),
    runner,
    deliveryComponent,
  );
  await expect(outcome).rejects.toThrow("k3d-kore-local");
  await expect(outcome).rejects.toThrow("Unable to connect to the server");
});
