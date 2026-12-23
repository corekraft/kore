import { beforeAll, expect, test } from "vitest";
import { parseDocument } from "yaml";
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

interface Environment {
  name: string;
  value?: string;
  valueFrom?: unknown;
}

interface Container {
  name: string;
  env: Environment[];
  volumeMounts: { name: string; mountPath: string; readOnly?: boolean }[];
}

interface Pod {
  serviceAccountName: string;
  containers: Container[];
  initContainers?: Container[];
  volumes: { name: string; [source: string]: unknown }[];
}

interface Role extends Manifest {
  rules: unknown[];
  roleRef: unknown;
  subjects: unknown[];
  data: Record<string, string>;
}

const directory = "/var/run/secrets/agent-runtime-substrate";
const templateDirectory = "/etc/agent-runtime/actor-template";
let repository: Repository;

beforeAll(async () => {
  repository = withService(await loadRepository("nonprod", await findRoot()));
});

async function manifests(substrate: boolean): Promise<Role[]> {
  const environment = repository.environment;
  return (await rendered(
    {
      ...repository,
      environment: {
        ...environment,
        features: { ...environment.features, "agent-substrate": substrate },
      },
    },
    "kore-agent-runtime",
    "--set-string",
    `image.digest=${digest}`,
  )) as Role[];
}

function ofKind(found: Role[], ...kinds: string[]): Role[] {
  return found.filter((manifest) => kinds.includes(manifest.kind));
}

function pod(found: Role[]): Pod {
  const [deployment] = ofKind(found, "Deployment");
  return (deployment!.spec as { template: { spec: Pod } }).template.spec;
}

function substrateSettings(found: Role[]): Record<string, string | undefined> {
  return Object.fromEntries(
    pod(found)
      .containers[0]!.env.filter(({ name }) =>
        name.startsWith("AGENTRUNTIME_SUBSTRATE_"),
      )
      .map(({ name, value }) => [name, value]),
  );
}

test("with agent substrate off, the pod gets no identity, volume or setting for it, and the chart grants no right", async () => {
  const found = await manifests(false);

  expect(Object.keys(substrateSettings(found))).toEqual([
    "AGENTRUNTIME_SUBSTRATE_RECORDS",
  ]);
  expect(pod(found).volumes.map(({ name }) => name)).not.toContain("substrate");
  expect(pod(found).volumes.map(({ name }) => name)).not.toContain(
    "actor-template",
  );
  expect(
    ofKind(found, "ClusterRole", "ClusterRoleBinding", "Role", "RoleBinding"),
  ).toEqual([]);
});

test("with agent substrate on, the service gets each setting of the Substrate adapter", async () => {
  expect(substrateSettings(await manifests(true))).toEqual({
    AGENTRUNTIME_SUBSTRATE_RECORDS: "/var/lib/agent-runtime/records",
    AGENTRUNTIME_SUBSTRATE_KUBECONFIG: `${directory}/kubeconfig`,
    AGENTRUNTIME_SUBSTRATE_ENDPOINT: "api.ate-system.svc:443",
    AGENTRUNTIME_SUBSTRATE_TOKENFILE: `${directory}/token`,
    AGENTRUNTIME_SUBSTRATE_ROUTER: "atenet-router.ate-system.svc:8443",
    AGENTRUNTIME_SUBSTRATE_ROUTERCREDENTIALS: `${directory}/router-credentials.pem`,
    AGENTRUNTIME_SUBSTRATE_ROUTERCA: `${directory}/router-ca.pem`,
    AGENTRUNTIME_SUBSTRATE_ATESPACE: "agent-runtime",
    AGENTRUNTIME_SUBSTRATE_TEMPLATEFILE: `${templateDirectory}/name`,
  });
});

test("the token is short-lived and for the Substrate API, and the router identity and CA come from the cluster", async () => {
  const volume = pod(await manifests(true)).volumes.find(
    ({ name }) => name === "substrate",
  );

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
        {
          configMap: {
            name: "agent-runtime-kubeconfig",
            items: [{ key: "kubeconfig", path: "kubeconfig" }],
          },
        },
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

test("only the service container mounts them, read-only, and a missing template name does not hold the pod", async () => {
  const spec = pod(await manifests(true));

  expect(spec.initContainers).toBeUndefined();
  expect(spec.containers.map(({ name }) => name)).toEqual(["app"]);
  expect(spec.containers[0]!.volumeMounts).toEqual(
    expect.arrayContaining([
      { name: "substrate", mountPath: directory, readOnly: true },
      { name: "actor-template", mountPath: templateDirectory, readOnly: true },
    ]),
  );
  expect(spec.volumes).toContainEqual({
    name: "actor-template",
    configMap: { name: "agent-runtime-actor-template", optional: true },
  });
});

test("the kubeconfig names the API of the cluster and the files of the pod, and holds no credential", async () => {
  const [config] = ofKind(await manifests(true), "ConfigMap").filter(
    ({ metadata }) => metadata.name === "agent-runtime-kubeconfig",
  );
  const account = "/var/run/secrets/kubernetes.io/serviceaccount";

  expect(parseDocument(config!.data["kubeconfig"]!).toJS()).toEqual({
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

test("the only right of the pod in the cluster is to get and list the trust bundles", async () => {
  const found = await manifests(true);
  const grants = ofKind(
    found,
    "ClusterRole",
    "ClusterRoleBinding",
    "Role",
    "RoleBinding",
  );

  expect(grants.map(({ kind }) => kind)).toEqual([
    "ClusterRole",
    "ClusterRoleBinding",
  ]);
  expect(grants[0]!.rules).toEqual([
    {
      apiGroups: ["certificates.k8s.io"],
      resources: ["clustertrustbundles"],
      verbs: ["get", "list"],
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
      name: pod(found).serviceAccountName,
      namespace: "agent-runtime--nonprod",
    },
  ]);
});
