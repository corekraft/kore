import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot, loadRepository } from "../../src/config/index.js";

const run = promisify(execFile);
const store = "ate-golden-store";
const actorPool = "actor-id-ca-pool";

interface Env {
  name: string;
  value?: string;
  valueFrom?: { secretKeyRef?: { name: string; key: string } };
}

interface Container {
  name: string;
  image: string;
  args?: string[] | undefined;
  env?: Env[] | undefined;
  envFrom?: { secretRef?: { name: string } }[];
  resources?: unknown;
}

interface PodSpec {
  containers: Container[];
  initContainers?: Container[];
  volumes?: {
    name: string;
    secret?: { secretName: string; items?: { key: string }[] };
    projected?: {
      sources: { secret?: { name: string; items?: { key: string }[] } }[];
    };
  }[];
}

interface Manifest {
  kind: string;
  metadata: { name: string; namespace?: string };
  data?: Record<string, string>;
  spec?: {
    replicas?: number;
    template?: { metadata: Record<string, unknown>; spec: PodSpec };
  };
}

function documents(source: string): Manifest[] {
  return parseAllDocuments(source)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

async function chartPath(): Promise<string> {
  return join(await findRoot(), "infra/charts/platform-substrate");
}

async function rendered(values: string[] = []): Promise<Manifest[]> {
  const { stdout } = await run("helm", [
    "template",
    "kore-agent-substrate",
    await chartPath(),
    "--namespace",
    "ate-system",
    ...values,
  ]);
  return documents(stdout);
}

async function upstream(file: string): Promise<Manifest[]> {
  return documents(
    await readFile(
      join(await chartPath(), "upstream/manifests/ate-install", file),
      "utf8",
    ),
  );
}

function deployment(manifests: Manifest[], name: string) {
  return manifests.find(
    (m) => m.kind === "Deployment" && m.metadata.name === name,
  )!;
}

function containersOf(manifest: Manifest): Container[] {
  const pod = manifest.spec!.template!.spec;
  return [...(pod.initContainers ?? []), ...pod.containers];
}

async function data(name: string, values: string[] = []) {
  return (await rendered(values)).find(
    (m) => m.kind === "ConfigMap" && m.metadata.name === name,
  )!.data!;
}

function ownerFlags(manifests: Manifest[]) {
  return containersOf(deployment(manifests, "ate-api-server"))
    .flatMap(({ args }) => args ?? [])
    .filter((arg) => arg.startsWith("--authz-bootstrap-owners="))
    .map((arg) => arg.slice(arg.indexOf("=") + 1));
}

test("starts ate-api-server with each bootstrap owner of the values and no other, by default no ServiceAccount", async () => {
  expect(ownerFlags(await rendered())).toEqual(["kore-no-bootstrap-owner"]);
  expect(
    ownerFlags(await rendered(["--set", "apiServer.bootstrapOwners={a,b}"])),
  ).toEqual(["a", "b"]);
});

test("sets ate-controller to refuse in atunnel each name that no rule allows", async () => {
  const flags = containersOf(deployment(await rendered(), "ate-controller"))
    .flatMap(({ args }) => args ?? [])
    .filter((arg) => arg.startsWith("--dns-egress-policy"));
  expect(flags).toEqual(["--dns-egress-policy=enforce-in-atunnel"]);
});

test("counts the component ready only when each server that it renders is available, after the certificate signer", async () => {
  const { catalog } = await loadRepository("local");
  const component = catalog.components.find(
    ({ name }) => name === "kore-agent-substrate",
  )!;
  const servers = (await rendered())
    .filter((m) => ["Deployment", "DaemonSet"].includes(m.kind))
    .map((m) => `${m.kind.toLowerCase()}/${m.metadata.name}`);
  expect(servers).toHaveLength(5);
  expect(component.readiness).toEqual(expect.arrayContaining(servers));
  expect(component.dependencies).toContain("kore-agent-substrate-signer");
});

test("refuses an empty list of bootstrap owners, and names the value to set and when to name the setup account", async () => {
  await expect(
    rendered(["--set-json", "apiServer.bootstrapOwners=[]"]),
  ).rejects.toThrow(
    "apiServer.bootstrapOwners is empty. ate-api-server does not start without an owner. Set it to [kore-no-bootstrap-owner], which names nobody. For a first setup, a rebuild or a new sandbox image only, name the setup ServiceAccount, as system:serviceaccount:<namespace>:<name>, with agent-runtime.sandbox-api off.",
  );
});

test("gives the writer keys of the store only to the object-store plugin, by reference", async () => {
  const uses = (await rendered())
    .filter((m) => m.kind === "Deployment")
    .flatMap((m) =>
      containersOf(m).flatMap((c) =>
        (c.env ?? [])
          .filter((e) => e.valueFrom?.secretKeyRef?.name === store)
          .map(
            (e) =>
              `${m.metadata.name}/${c.name} ${e.name} ${e.valueFrom!.secretKeyRef!.key}`,
          ),
      ),
    );
  expect(uses).toEqual([
    "ate-api-server/objectstore-plugin AWS_ACCESS_KEY_ID writer-access-key-id",
    "ate-api-server/objectstore-plugin AWS_SECRET_ACCESS_KEY writer-secret-access-key",
  ]);
});

test("points the object-store plugin at the store that the values name, over S3", async () => {
  const plugin = containersOf(
    deployment(
      await rendered([
        "--set",
        "store.endpoint=http://elsewhere:9000",
        "--set",
        "store.region=eu-test-1",
      ]),
      "ate-api-server",
    ),
  ).find(({ name }) => name === "objectstore-plugin")!;
  const set = (plugin.env ?? [])
    .filter((e) => /^(ATE_STORAGE_BACKEND|AWS_)/.test(e.name) && !e.valueFrom)
    .map((e) => [e.name, e.value]);
  expect(Object.fromEntries(set)).toEqual({
    ATE_STORAGE_BACKEND: "s3",
    AWS_ENDPOINT_URL: "http://elsewhere:9000",
    AWS_REGION: "eu-test-1",
    AWS_S3_USE_PATH_STYLE: "true",
  });
});

test("gives only ate-api-server the entry pool of the actor CA, the gateway only its certificate, and no part the whole Secret", async () => {
  const mounts: string[] = [];
  for (const m of await rendered()) {
    const pod = m.spec?.template?.spec;
    if (!pod) {
      continue;
    }
    for (const volume of pod.volumes ?? []) {
      const secrets = [
        ...(volume.secret?.secretName === actorPool ? [volume.secret] : []),
        ...(volume.projected?.sources ?? []).flatMap(({ secret }) =>
          secret?.name === actorPool ? [secret] : [],
        ),
      ];
      for (const secret of secrets) {
        mounts.push(
          `${m.metadata.name} ${secret.items?.map(({ key }) => key).join()}`,
        );
      }
    }
    for (const c of containersOf(m)) {
      expect(JSON.stringify([c.env, c.envFrom])).not.toContain(actorPool);
    }
  }
  expect(mounts).toEqual(["atenet-egress ca.crt", "ate-api-server pool"]);
});

test.each([
  ["ate-api-server", "ate-api-server.yaml"],
  ["ate-controller", "ate-controller.yaml"],
])(
  "changes in the upstream %s only the images, the memory, the copies, the owners and the store",
  async (name, file) => {
    const kept = (manifest: Manifest) => {
      const copy = structuredClone(manifest);
      delete copy.spec!.replicas;
      delete copy.spec!.template!.metadata["annotations"];
      for (const container of containersOf(copy)) {
        delete container.resources;
        container.image = "";
        container.args = container.args?.filter(
          (arg) =>
            !/^--(authz-bootstrap-owners|egress-gateway-spiffe-id)=/.test(arg),
        );
        container.env = container.env?.filter(
          (e) => !/^(ATE_STORAGE_BACKEND|AWS_.*)$/.test(e.name),
        );
      }
      return copy;
    };
    expect(kept(deployment(await rendered(), name))).toEqual(
      kept(deployment(await upstream(file), name)),
    );
  },
);

test("renders each service account, service and disruption budget of the servers and atelet as upstream wrote them", async () => {
  const workloadless = (manifests: Manifest[]) =>
    manifests
      .filter((m) =>
        ["ServiceAccount", "Service", "PodDisruptionBudget"].includes(m.kind),
      )
      .filter((m) => m.metadata.name !== "agent-runtime-template-reader")
      .sort((a, b) =>
        `${a.kind}/${a.metadata.name}`.localeCompare(
          `${b.kind}/${b.metadata.name}`,
        ),
      );
  const expected = workloadless([
    ...(await upstream("ate-api-server.yaml")),
    ...(await upstream("ate-controller.yaml")),
    ...(await upstream("atelet.yaml")),
  ]);
  expect(expected.length).toBeGreaterThan(0);
  const testedElsewhere = [
    store,
    "atenet-router",
    "atenet-egress",
    "postgres",
    "golden-digest",
  ];
  const installed = (await rendered()).filter(
    (m) => !testedElsewhere.includes(m.metadata.name),
  );
  expect(workloadless(installed)).toEqual(expected);
});

test("connects to the database with certificates and no password", async () => {
  const env = await data("ate-api-server-envvars");
  for (const [key, user] of [
    [
      "ATE_API_POSTGRES_READ_WRITE_CONNECTION_STRING",
      "substrate_readwrite_user",
    ],
    ["ATE_API_POSTGRES_OWNER_CONNECTION_STRING", "substrate_owner_user"],
  ] as const) {
    const url = new URL(env[key]!);
    expect([url.username, url.password, url.host]).toEqual([
      user,
      "",
      "postgres.ate-system.svc:5432",
    ]);
    expect(url.searchParams.get("sslmode")).toBe("verify-full");
    expect(url.searchParams.get("sslcert")).toBe(
      `/run/postgres.podcert.ate.dev/${user}.pem`,
    );
  }
});

test("names the database schema and the roles that upstream's setup creates", async () => {
  const env = await data("ate-api-server-envvars");
  expect({
    schema: env["ATE_API_POSTGRES_SCHEMA"],
    owner: env["ATE_API_POSTGRES_OWNER_ROLE"],
    readWrite: env["ATE_API_POSTGRES_READ_WRITE_ROLE"],
  }).toEqual({
    schema: "substrate",
    owner: "substrate_owner",
    readWrite: "substrate_readwrite",
  });
});

test("trusts only the tokens of the cluster issuer that the values name, for the audience of the API", async () => {
  const config = await data("ate-api-authentication", [
    "--set",
    "clusterIssuer=https://issuer.test",
  ]);
  expect(parseAllDocuments(config["authentication.yaml"]!)[0]!.toJS()).toEqual({
    jwtProviders: [
      {
        name: "kubernetes",
        issuer: "https://issuer.test",
        audiences: ["api.ate-system.svc"],
      },
    ],
  });
});

test("reads the token and the certificate of the cluster to check the in-cluster issuer", async () => {
  const config = await data("ate-api-authentication");
  const [provider] = (
    parseAllDocuments(config["authentication.yaml"]!)[0]!.toJS() as {
      jwtProviders: Record<string, string>[];
    }
  ).jwtProviders;
  expect(provider).toMatchObject({
    issuer: "https://kubernetes.default.svc.cluster.local",
    certificateAuthorityFile:
      "/var/run/secrets/kubernetes.io/serviceaccount/ca.crt",
    discoveryTokenFile: "/var/run/secrets/kubernetes.io/serviceaccount/token",
  });
});
