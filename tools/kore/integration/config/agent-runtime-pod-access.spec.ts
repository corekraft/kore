import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { beforeAll, expect, test } from "vitest";
import { parseAllDocuments, parseDocument } from "yaml";
import {
  findRoot,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import {
  digest,
  rendered,
  withService,
  type Manifest,
} from "./agent-runtime-component-support.js";
import {
  substrateApiDialPort,
  substrateRouterServicePort,
} from "./agent-substrate-upstream-render-support.js";

interface Pod {
  serviceAccountName: string;
  initContainers?: unknown[];
  containers: {
    name: string;
    env: { name: string; value?: string }[];
    volumeMounts: unknown[];
  }[];
  volumes: { name: string; [source: string]: unknown }[];
}

interface Rendered extends Manifest {
  rules?: unknown[];
  roleRef?: unknown;
  subjects?: unknown[];
  data?: Record<string, string>;
}

const run = promisify(execFile);
const directory = "/var/run/secrets/agent-runtime-substrate";
const namespace = "agent-runtime--nonprod";
let repository: Repository;

beforeAll(async () => {
  repository = withService(await loadRepository("nonprod", await findRoot()));
});

async function manifests(
  substrate: boolean,
  ...args: string[]
): Promise<Rendered[]> {
  const environment = repository.environment;
  const features = { ...environment.features, "agent-substrate": substrate };
  return rendered(
    { ...repository, environment: { ...environment, features } },
    "kore-agent-runtime",
    "--set-string",
    `image.digest=${digest}`,
    ...args,
  );
}

async function podAnnotations(...args: string[]): Promise<unknown> {
  const [deployment] = ofKind(await manifests(true, ...args), "Deployment");
  return (
    deployment!.spec as { template: { metadata: { annotations?: unknown } } }
  ).template.metadata.annotations;
}

function ofKind(found: Rendered[], ...kinds: string[]): Rendered[] {
  return found.filter((manifest) => kinds.includes(manifest.kind));
}

function deployed(found: Rendered[]): Pod {
  const [deployment] = ofKind(found, "Deployment");
  return (deployment!.spec as { template: { spec: Pod } }).template.spec;
}

function substrateSettings(found: Rendered[]): Record<string, unknown> {
  return Object.fromEntries(
    deployed(found)
      .containers[0]!.env.filter(({ name }) =>
        name.startsWith("AGENTRUNTIME_SUBSTRATE_"),
      )
      .map(({ name, value }) => [name, value]),
  );
}

const grantKinds = [
  "ClusterRole",
  "ClusterRoleBinding",
  "Role",
  "RoleBinding",
] as const;

test("with agent substrate off, the pod gets no identity, volume or setting for it, and the chart grants no right", async () => {
  const found = await manifests(false);

  expect(Object.keys(substrateSettings(found))).toEqual([
    "AGENTRUNTIME_SUBSTRATE_RECORDS",
    "AGENTRUNTIME_SUBSTRATE_INSTALLTIMEOUTSECONDS",
  ]);
  expect(deployed(found).volumes.map(({ name }) => name)).not.toContain(
    "substrate",
  );
  expect(ofKind(found, ...grantKinds)).toEqual([]);
});

test("with agent substrate on, the service gets each setting of the Substrate adapter, and the atespace and template only as a file", async () => {
  expect(substrateSettings(await manifests(true))).toEqual({
    AGENTRUNTIME_SUBSTRATE_RECORDS: "/var/lib/agent-runtime/records",
    AGENTRUNTIME_SUBSTRATE_INSTALLTIMEOUTSECONDS: "270",
    AGENTRUNTIME_SUBSTRATE_KUBECONFIG: `${directory}/kubeconfig`,
    AGENTRUNTIME_SUBSTRATE_ENDPOINT: `api.ate-system.svc:${await substrateApiDialPort()}`,
    AGENTRUNTIME_SUBSTRATE_TOKENFILE: `${directory}/token`,
    AGENTRUNTIME_SUBSTRATE_ROUTER: `atenet-router.ate-system.svc:${await substrateRouterServicePort()}`,
    AGENTRUNTIME_SUBSTRATE_ROUTERCREDENTIALS: `${directory}/router-credentials.pem`,
    AGENTRUNTIME_SUBSTRATE_ROUTERCA: `${directory}/router-ca.pem`,
    AGENTRUNTIME_SUBSTRATE_TEMPLATEFILE: `${directory}/actor-template.json`,
  });
});

test("the pod carries a checksum of the actor template beside that of the flags, so that a new template restarts the service", async () => {
  expect(
    await podAnnotations(
      "--set-string",
      "substrateSetupVersion=fedcba9876543210",
      "--set-json",
      'flags={"agent-runtime.substrate":true}',
    ),
  ).toEqual({
    "checksum/actor-template": "fedcba9876543210",
    "checksum/flags": expect.stringMatching(/^[0-9a-f]{64}$/),
  });
  expect(await podAnnotations()).toEqual({
    "checksum/flags": expect.stringMatching(/^[0-9a-f]{64}$/),
  });
});

test("the pod takes a short-lived token, its router identity, the CA and the files, and no optional source, so it does not start before each one exists", async () => {
  const volume = deployed(await manifests(true)).volumes.find(
    ({ name }) => name === "substrate",
  );
  const file = (name: string, key: string) => ({
    configMap: { name, items: [{ key, path: key }] },
  });

  expect(volume).toEqual({
    name: "substrate",
    projected: {
      sources: [
        {
          serviceAccountToken: {
            audience: "api.ate-system.svc",
            expirationSeconds: 600,
            path: "token",
          },
        },
        file("agent-runtime-kubeconfig", "kubeconfig"),
        file("agent-runtime-actor-template", "actor-template.json"),
        {
          podCertificate: {
            signerName: "podidentity.podcert.ate.dev/identity",
            keyType: "ECDSAP256",
            credentialBundlePath: "router-credentials.pem",
          },
        },
        {
          clusterTrustBundle: {
            signerName: "servicedns.podcert.ate.dev/identity",
            labelSelector: {
              matchLabels: { "podcert.ate.dev/canarying": "live" },
            },
            path: "router-ca.pem",
          },
        },
      ],
    },
  });
});

test("only the service container mounts them, read-only", async () => {
  const spec = deployed(await manifests(true));

  expect(spec.initContainers).toBeUndefined();
  expect(spec.containers.map(({ name }) => name)).toEqual(["app"]);
  expect(spec.containers[0]!.volumeMounts).toContainEqual({
    name: "substrate",
    mountPath: directory,
    readOnly: true,
  });
});

test("in Substrate the service has rights only in its own atespace: the access policy of that atespace makes its account the editor, and no other file of the setup names it", async () => {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "platform-substrate",
    join(root, "infra/charts/platform-substrate"),
    "--namespace",
    "ate-system",
    "--values",
    join(root, "infra/environments/nonprod/values/agent-substrate.yaml"),
    "--set",
    `sandbox.image=ghcr.io/corekraft/agent-runtime/agent-sandbox@${digest}`,
  ]);
  const setup = parseAllDocuments(stdout)
    .map((document) => document.toJS() as Rendered | null)
    .find(
      (manifest) =>
        manifest?.kind === "ConfigMap" &&
        manifest.metadata.name === "substrate-setup",
    )!.data!;
  const account = deployed(await manifests(true)).serviceAccountName;

  expect(JSON.parse(setup["actor-template.json"]!).metadata.atespace).toBe(
    "agent-runtime",
  );
  expect(JSON.parse(setup["access-policy.json"]!).bindings).toContainEqual({
    role: "editor",
    members: [`user:system:serviceaccount:${namespace}:${account}`],
  });
  const naming = Object.keys(setup).filter((file) =>
    setup[file]!.includes(`system:serviceaccount:${namespace}:${account}`),
  );
  expect(naming).toEqual(["access-policy.json"]);
});

test("the kubeconfig names the API of the cluster and the files of the pod, and holds no credential", async () => {
  const [config] = ofKind(await manifests(true), "ConfigMap").filter(
    ({ metadata }) => metadata.name === "agent-runtime-kubeconfig",
  );
  const account = "/var/run/secrets/kubernetes.io/serviceaccount";

  expect(parseDocument(config!.data!["kubeconfig"]!).toJS()).toEqual({
    apiVersion: "v1",
    kind: "Config",
    clusters: [
      {
        name: "in-cluster",
        cluster: {
          server: "https://kubernetes.default.svc",
          "certificate-authority": `${account}/ca.crt`,
        },
      },
    ],
    users: [{ name: "agent-runtime", user: { tokenFile: `${account}/token` } }],
    contexts: [
      {
        name: "in-cluster",
        context: { cluster: "in-cluster", user: "agent-runtime" },
      },
    ],
    "current-context": "in-cluster",
  });
});

test("in the cluster the service reads only the public trust bundles: its one right is to list them", async () => {
  const found = await manifests(true);
  const grants = ofKind(found, ...grantKinds);

  expect(grants.map(({ kind }) => kind)).toEqual([
    "ClusterRole",
    "ClusterRoleBinding",
  ]);
  expect(grants[0]!.rules).toEqual([
    {
      apiGroups: ["certificates.k8s.io"],
      resources: ["clustertrustbundles"],
      verbs: ["list"],
    },
  ]);
  expect(grants[1]!.roleRef).toEqual({
    apiGroup: "rbac.authorization.k8s.io",
    kind: "ClusterRole",
    name: grants[0]!.metadata.name,
  });
  expect(grants[1]!.subjects).toEqual([
    {
      kind: "ServiceAccount",
      name: deployed(found).serviceAccountName,
      namespace,
    },
  ]);
});
