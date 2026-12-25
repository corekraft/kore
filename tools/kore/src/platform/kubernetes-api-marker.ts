import { createHash } from "node:crypto";
import {
  featureEnabled,
  type Component,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";

const releases = new Set(["kore-agent-runtime", "kore-agent-substrate"]);
const flag = "agent-substrate";
const slice = "EndpointSlice default/kubernetes";
const markerLength = 16;

interface EndpointSlice {
  endpoints?: { addresses?: string[] }[] | null;
  ports?: { protocol?: string; port?: number }[] | null;
}

export async function kubernetesApiMarker(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<string | undefined> {
  if (
    !releases.has(component.name) ||
    !featureEnabled(repository.environment, flag)
  ) {
    return undefined;
  }
  const at = [
    "--context",
    repository.environment.kubeContext,
    "--namespace",
    "default",
    "get",
    "endpointslice/kubernetes",
  ];
  const command = `kubectl --context ${repository.environment.kubeContext} --namespace default get endpointslice kubernetes`;
  let stdout: string;
  try {
    ({ stdout } = await runner.run(
      "kubectl",
      [...at, "--ignore-not-found", "--output", "json"],
      { capture: true },
    ));
  } catch (error) {
    throw new Error(
      `Cannot read the ${slice}, which gives the address of the Kubernetes API to ${component.name}: ${error instanceof Error ? error.message : String(error)}. Run \`${command}\` to see the cause, then run kore platform up again.`,
    );
  }
  const found = (
    stdout.trim() === "" ? {} : JSON.parse(stdout)
  ) as EndpointSlice;
  const addresses = (found.endpoints ?? []).flatMap(
    (endpoint) => endpoint.addresses ?? [],
  );
  const ports = (found.ports ?? []).map(
    ({ protocol, port }) => `${protocol}/${port}`,
  );
  if (addresses.length === 0 || ports.length === 0) {
    throw new Error(
      `The ${slice} gives no address or no port of the Kubernetes API, and ${component.name} needs both, so nothing was installed. Run \`${command}\`, repair the cluster, then run kore platform up again.`,
    );
  }
  return createHash("sha256")
    .update(JSON.stringify([addresses.sort(), ports.sort()]))
    .digest("hex")
    .slice(0, markerLength);
}
