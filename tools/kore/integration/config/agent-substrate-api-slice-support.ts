import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { rendered } from "./agent-substrate-store-render-support.js";

export interface Slice {
  addresses: string[];
  ports: number[];
}

interface Kind {
  apiVersion: string;
  kind: string;
}

const slicePath =
  "/apis/discovery.k8s.io/v1/namespaces/default/endpointslices/kubernetes";

function discovery(kinds: Kind[]): Record<string, unknown> {
  const served = new Map<string, Set<string>>();
  for (const { apiVersion, kind } of kinds) {
    served.set(apiVersion, (served.get(apiVersion) ?? new Set()).add(kind));
  }
  const groups = new Map<string, { groupVersion: string; version: string }[]>();
  for (const groupVersion of served.keys()) {
    const [name, version] = groupVersion.split("/");
    if (version) {
      groups.set(name!, [
        ...(groups.get(name!) ?? []),
        { groupVersion, version },
      ]);
    }
  }
  return {
    "/version": { major: "1", minor: "35", gitVersion: "v1.35.0" },
    "/api": { kind: "APIVersions", versions: ["v1"] },
    "/apis": {
      kind: "APIGroupList",
      apiVersion: "v1",
      groups: [...groups].map(([name, versions]) => ({
        name,
        versions,
        preferredVersion: versions[0],
      })),
    },
    ...Object.fromEntries(
      [...served].map(([groupVersion, found]) => [
        groupVersion === "v1" ? "/api/v1" : `/apis/${groupVersion}`,
        {
          kind: "APIResourceList",
          groupVersion,
          resources: [...found].map((kind) => ({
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

function endpointSlice({ addresses, ports }: Slice) {
  return {
    apiVersion: "discovery.k8s.io/v1",
    kind: "EndpointSlice",
    metadata: { name: "kubernetes", namespace: "default" },
    addressType: "IPv4",
    endpoints: addresses.map((address) => ({ addresses: [address] })),
    ports: ports.map((port) => ({ name: "https", port, protocol: "TCP" })),
  };
}

export async function renderedOnCluster(slice: Slice) {
  const offline = (await rendered()) as unknown as Kind[];
  const found: Record<string, unknown> = {
    ...discovery([
      ...offline,
      { apiVersion: "discovery.k8s.io/v1", kind: "EndpointSlice" },
    ]),
    [slicePath]: endpointSlice(slice),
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
    return await rendered([
      "--dry-run=server",
      "--disable-openapi-validation",
      "--kubeconfig=/dev/null",
      `--kube-apiserver=http://127.0.0.1:${port}`,
    ]);
  } finally {
    server.close();
  }
}
