import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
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
let repository: Repository;

beforeAll(async () => {
  repository = withService(await loadRepository("nonprod", await findRoot()));
});

const served: Record<string, string[]> = {
  v1: [
    "ConfigMap",
    "Endpoints",
    "PersistentVolumeClaim",
    "Service",
    "ServiceAccount",
  ],
  "apps/v1": ["Deployment"],
  "networking.k8s.io/v1": ["NetworkPolicy"],
  "rbac.authorization.k8s.io/v1": ["ClusterRole", "ClusterRoleBinding"],
};

function discovery(): Record<string, unknown> {
  const groups = Object.keys(served).filter((version) => version !== "v1");
  return {
    "/version": { major: "1", minor: "35", gitVersion: "v1.35.0" },
    "/api": { kind: "APIVersions", versions: ["v1"] },
    "/apis": {
      kind: "APIGroupList",
      apiVersion: "v1",
      groups: groups.map((groupVersion) => {
        const [name, version] = groupVersion.split("/");
        const served = { groupVersion, version };
        return { name, versions: [served], preferredVersion: served };
      }),
    },
    ...Object.fromEntries(
      Object.entries(served).map(([groupVersion, kinds]) => [
        groupVersion === "v1" ? "/api/v1" : `/apis/${groupVersion}`,
        {
          kind: "APIResourceList",
          groupVersion,
          resources: kinds.map((kind) => ({
            name:
              kind === "Endpoints"
                ? "endpoints"
                : `${kind.toLowerCase().replace(/y$/, "ie")}s`,
            singularName: kind.toLowerCase(),
            namespaced: !kind.startsWith("Cluster"),
            kind,
            verbs: ["get", "list"],
          })),
        },
      ]),
    ),
  };
}

function setup(data: Record<string, string>): Record<string, unknown> {
  return {
    "/api/v1/namespaces/agent-runtime-substrate-setup/configmaps/substrate-setup":
      {
        apiVersion: "v1",
        kind: "ConfigMap",
        metadata: { name: "substrate-setup" },
        data,
      },
  };
}

const kubernetesApi = {
  "/api/v1/namespaces/default/endpoints/kubernetes": {
    apiVersion: "v1",
    kind: "Endpoints",
    metadata: { name: "kubernetes" },
    subsets: [
      {
        addresses: [{ ip: "192.0.2.10" }, { ip: "2001:db8::10" }],
        ports: [{ name: "https", port: 6443, protocol: "TCP" }],
      },
    ],
  },
};

async function manifestsFromCluster(
  objects: Record<string, unknown>,
  substrate = true,
): Promise<Role[]> {
  const found: Record<string, unknown> = { ...discovery(), ...objects };
  const server = createServer((request, response) => {
    const body = found[(request.url ?? "").split("?")[0]!];
    response.writeHead(body ? 200 : 404, {
      "Content-Type": "application/json",
    });
    response.end(JSON.stringify(body ?? { kind: "Status", code: 404 }));
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  try {
    const { port } = server.address() as AddressInfo;
    return await manifests(
      substrate,
      "--dry-run=server",
      "--disable-openapi-validation",
      "--kubeconfig=/dev/null",
      `--kube-apiserver=http://127.0.0.1:${port}`,
    );
  } finally {
    server.close();
  }
}

async function manifests(
  substrate: boolean,
  ...flags: string[]
): Promise<Role[]> {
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
    ...flags,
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
    "AGENTRUNTIME_SUBSTRATE_INSTALLTIMEOUTSECONDS",
  ]);
  expect(pod(found).volumes.map(({ name }) => name)).not.toContain("substrate");
  expect(
    ofKind(found, "ClusterRole", "ClusterRoleBinding", "Role", "RoleBinding"),
  ).toEqual([]);
});

test("with agent substrate on, the service gets each setting of the Substrate adapter", async () => {
  expect(substrateSettings(await manifests(true))).toEqual({
    AGENTRUNTIME_SUBSTRATE_RECORDS: "/var/lib/agent-runtime/records",
    AGENTRUNTIME_SUBSTRATE_INSTALLTIMEOUTSECONDS: "270",
    AGENTRUNTIME_SUBSTRATE_KUBECONFIG: `${directory}/kubeconfig`,
    AGENTRUNTIME_SUBSTRATE_ENDPOINT: "api.ate-system.svc:443",
    AGENTRUNTIME_SUBSTRATE_TOKENFILE: `${directory}/token`,
    AGENTRUNTIME_SUBSTRATE_ROUTER: "atenet-router.ate-system.svc:8443",
    AGENTRUNTIME_SUBSTRATE_ROUTERCREDENTIALS: `${directory}/router-credentials.pem`,
    AGENTRUNTIME_SUBSTRATE_ROUTERCA: `${directory}/router-ca.pem`,
  });
});

test("the atespace and the template name come from the ConfigMap of the Substrate setup", async () => {
  const found = await manifestsFromCluster(
    setup({
      atespace: "agent-runtime",
      "actor-template-name": "sandbox-0123456789ab",
    }),
  );

  expect(substrateSettings(found)).toMatchObject({
    AGENTRUNTIME_SUBSTRATE_ATESPACE: "agent-runtime",
    AGENTRUNTIME_SUBSTRATE_TEMPLATE: "sandbox-0123456789ab",
  });
});

test("a setup with no template yet gives the atespace and no template name", async () => {
  const settings = substrateSettings(
    await manifestsFromCluster(setup({ atespace: "agent-runtime" })),
  );

  expect(settings["AGENTRUNTIME_SUBSTRATE_ATESPACE"]).toBe("agent-runtime");
  expect(Object.keys(settings)).not.toContain("AGENTRUNTIME_SUBSTRATE_TEMPLATE");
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

test("only the service container mounts them, read-only", async () => {
  const spec = pod(await manifests(true));

  expect(spec.initContainers).toBeUndefined();
  expect(spec.containers.map(({ name }) => name)).toEqual(["app"]);
  expect(spec.containers[0]!.volumeMounts).toContainEqual({
    name: "substrate",
    mountPath: directory,
    readOnly: true,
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

function egress(found: Role[]): unknown[] {
  const [policy] = ofKind(found, "NetworkPolicy");
  return (policy!.spec as { egress: unknown[] }).egress;
}

test("the pod may reach exactly the addresses and the port of the Kubernetes API of its cluster", async () => {
  const before = egress(await manifests(false));

  expect(egress(await manifestsFromCluster(kubernetesApi))).toEqual([
    ...before,
    {
      to: [
        { ipBlock: { cidr: "192.0.2.10/32" } },
        { ipBlock: { cidr: "2001:db8::10/128" } },
      ],
      ports: [{ protocol: "TCP", port: 6443 }],
    },
  ]);
});

test("a render with no cluster to read, or with agent substrate off, opens nothing to the Kubernetes API", async () => {
  const before = egress(await manifests(false));

  expect(egress(await manifests(true))).toEqual(before);
  expect(egress(await manifestsFromCluster(kubernetesApi, false))).toEqual(
    before,
  );
});
