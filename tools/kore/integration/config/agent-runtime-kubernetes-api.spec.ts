import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { beforeAll, expect, test } from "vitest";
import {
  findRoot,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import { rendered, withService } from "./agent-runtime-component-support.js";

let repository: Repository;

beforeAll(async () => {
  repository = withService(await loadRepository("nonprod", await findRoot()));
});

const served: Record<string, string[]> = {
  v1: ["ConfigMap", "PersistentVolumeClaim", "Service", "ServiceAccount"],
  "apps/v1": ["Deployment"],
  "cert-manager.io/v1": ["Certificate"],
  "discovery.k8s.io/v1": ["EndpointSlice"],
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
        const preferred = { groupVersion, version };
        return { name, versions: [preferred], preferredVersion: preferred };
      }),
    },
    ...Object.fromEntries(
      Object.entries(served).map(([groupVersion, kinds]) => [
        groupVersion === "v1" ? "/api/v1" : `/apis/${groupVersion}`,
        {
          kind: "APIResourceList",
          groupVersion,
          resources: kinds.map((kind) => ({
            name: `${kind.toLowerCase().replace(/y$/, "ie")}s`,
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

function slice(addresses: string[]) {
  return {
    apiVersion: "discovery.k8s.io/v1",
    kind: "EndpointSlice",
    metadata: { name: "kubernetes", namespace: "default" },
    addressType: "IPv4",
    endpoints: addresses.map((address) => ({ addresses: [address] })),
    ports: [{ name: "https", port: 6443, protocol: "TCP" }],
  };
}

async function egress(substrate: boolean, ...flags: string[]) {
  const environment = repository.environment;
  const features = { ...environment.features, "agent-substrate": substrate };
  const found = await rendered(
    { ...repository, environment: { ...environment, features } },
    "kore-agent-runtime",
    ...flags,
  );
  const policy = found.find(({ kind }) => kind === "NetworkPolicy")!;
  return (policy.spec as { egress: unknown[] }).egress;
}

async function egressOnCluster(addresses: string[], substrate = true) {
  const found: Record<string, unknown> = {
    ...discovery(),
    "/apis/discovery.k8s.io/v1/namespaces/default/endpointslices/kubernetes":
      slice(addresses),
  };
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
    return await egress(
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

async function expectOneMoreRule(found: unknown[], rule: unknown) {
  const before = await egress(false);
  expect(found).toHaveLength(before.length + 1);
  expect(found).toEqual(expect.arrayContaining([...before, rule]));
}

test("the pod may reach exactly the addresses and the port of the Kubernetes API of its cluster", async () => {
  await expectOneMoreRule(
    await egressOnCluster(["192.0.2.10", "2001:db8::10"]),
    {
      to: [
        { ipBlock: { cidr: "192.0.2.10/32" } },
        { ipBlock: { cidr: "2001:db8::10/128" } },
      ],
      ports: [{ protocol: "TCP", port: 6443 }],
    },
  );
});

test("a cluster that gives no address of its API stops the install and says what to do", async () => {
  await expect(egressOnCluster([])).rejects.toThrow(
    /The EndpointSlice kubernetes in the namespace default gives no address or no port of the Kubernetes API, and the service needs both\. Check the cluster, then run kore platform up --environment <environment> again\./,
  );
});

test("a render with no cluster to read names a placeholder that is no address, so no cluster accepts it", async () => {
  await expectOneMoreRule(await egress(true), {
    to: [
      {
        ipBlock: {
          cidr: "the-kubernetes-api-address-was-not-read-install-with-kore-platform-up",
        },
      },
    ],
    ports: [{ protocol: "TCP", port: 443 }],
  });
});

test("with agent substrate off, nothing is opened to the Kubernetes API", async () => {
  expect(await egressOnCluster(["192.0.2.10"], false)).toEqual(
    await egress(false),
  );
});
