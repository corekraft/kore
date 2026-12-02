import type { K3dCluster } from "../config/index.js";

type K3dPort = K3dCluster["ports"][number];

const apiContainerPort = 6443;

export interface Binding {
  HostIp?: string;
  HostPort?: string;
}

export type PortMappings = Record<string, Binding[] | null>;

export interface Published {
  loadBalancerPort: number;
  hostAddress: string;
  hostPort?: number;
  protocol?: K3dPort["protocol"];
  featureFlag?: string;
}

export function apiHostAddress(cluster: K3dCluster): string {
  const first = cluster.ports[0];
  if (first === undefined) {
    throw new Error(
      "environment.k3d.ports declares no port, so the API port has no host address to bind; declare a loopback port",
    );
  }
  return first.hostAddress;
}

export function publishedPorts(cluster: K3dCluster): Published[] {
  return [
    ...cluster.ports,
    {
      loadBalancerPort: apiContainerPort,
      hostAddress: apiHostAddress(cluster),
    },
  ];
}

function listedMappings(
  entry: Record<string, unknown>,
): PortMappings | undefined {
  const nodes = (entry["nodes"] ?? []) as Record<string, unknown>[];
  return nodes.find((node) => node["role"] === "loadbalancer")?.[
    "portMappings"
  ] as PortMappings | undefined;
}

export function listingReportsMappings(
  entry: Record<string, unknown>,
): boolean {
  return listedMappings(entry) !== undefined;
}

function mappingsOf(
  entry: Record<string, unknown>,
  inspected: PortMappings | undefined,
): PortMappings | undefined {
  return listedMappings(entry) ?? inspected;
}

function protocolOf(port: Published): string {
  return port.protocol ?? "tcp";
}

function labelOf(port: Published, namedFlags: boolean): string {
  const name =
    port.protocol === "udp"
      ? `port ${port.loadBalancerPort}/udp`
      : `port ${port.loadBalancerPort}`;
  return namedFlags && port.featureFlag !== undefined
    ? `${name} (${port.featureFlag})`
    : name;
}

function bindingsUnder(
  mappings: PortMappings | undefined,
  port: Published,
): Binding[] {
  return Object.entries(mappings ?? {})
    .filter(([container]) => {
      const [number, protocol = "tcp"] = container.split("/");
      return (
        number === String(port.loadBalancerPort) &&
        protocol === protocolOf(port)
      );
    })
    .flatMap(([, bindings]) => bindings ?? []);
}

function bindingsOn(
  mappings: PortMappings | undefined,
  port: Published,
): Binding[] {
  return bindingsUnder(mappings, port).filter(
    (binding) =>
      port.hostPort === undefined ||
      String(binding.HostPort) === String(port.hostPort),
  );
}

function addressOf(
  binding: Binding,
  port: Published,
  inspected: PortMappings | undefined,
): string | undefined {
  return (
    binding.HostIp ||
    bindingsUnder(inspected, port)
      .filter((b) => String(b.HostPort) === String(binding.HostPort))
      .find((b) => b.HostIp)?.HostIp
  );
}

export function unreadablePorts(
  entry: Record<string, unknown>,
  cluster: K3dCluster,
  inspected?: PortMappings,
): Published[] {
  const mappings = mappingsOf(entry, inspected);
  return publishedPorts(cluster).filter((port) =>
    bindingsOn(mappings, port).some(
      (binding) => addressOf(binding, port, inspected) === undefined,
    ),
  );
}

export function drift(
  entry: Record<string, unknown>,
  cluster: K3dCluster,
  inspected?: PortMappings,
  namedFlags = false,
): string[] {
  const differences: string[] = [];
  const compare = (name: string, actual: unknown, wanted: unknown): void => {
    if (String(actual) !== String(wanted)) {
      differences.push(`${name}: ${String(actual)} != ${String(wanted)}`);
    }
  };
  compare("servers", entry["serversCount"], cluster.servers ?? 1);
  compare("agents", entry["agentsCount"], cluster.agents ?? 0);
  const mappings = mappingsOf(entry, inspected);
  if (mappings !== undefined) {
    for (const port of publishedPorts(cluster)) {
      const onPort = bindingsOn(mappings, port);
      if (onPort.length === 0) {
        if (port.hostPort !== undefined) {
          const under = bindingsUnder(mappings, port);
          compare(
            labelOf(port, namedFlags),
            under.length
              ? under.map((binding) => String(binding.HostPort)).join(",")
              : "unmapped",
            port.hostPort,
          );
        }
        continue;
      }
      const addresses = onPort.map(
        (binding) => addressOf(binding, port, inspected) ?? "unreported",
      );
      if (!addresses.includes(port.hostAddress)) {
        compare(
          `${labelOf(port, namedFlags)} address`,
          addresses.join(","),
          port.hostAddress,
        );
      }
    }
  }
  return differences;
}

export function unreadableMessage(
  clusterName: string,
  container: string,
  ports: readonly Published[],
  namedFlags = false,
): string {
  const names = ports.map((port) => labelOf(port, namedFlags)).join(", ");
  return `k3d cluster ${clusterName} does not report the host address of ${names} in \`k3d cluster list --output json\` or \`docker inspect ${container}\`; it cannot be checked against the overlay, and recreating the cluster does not change that. Check that k3d and Docker report the load balancer's port bindings.`;
}

export function differsMessage(
  clusterName: string,
  differences: readonly string[],
): string {
  return `k3d cluster ${clusterName} differs from the overlay (${differences.join("; ")}); recreate it with \`kore local down --prune\` then \`kore local up\``;
}

export function unmappedMessage(
  clusterName: string,
  container: string,
): string {
  return `k3d cluster ${clusterName} does not report its load balancer's port mappings in \`k3d cluster list --output json\` or \`docker inspect ${container}\`; it cannot be checked against the overlay, and recreating the cluster does not change that. Check that k3d and Docker report the load balancer's port bindings.`;
}
