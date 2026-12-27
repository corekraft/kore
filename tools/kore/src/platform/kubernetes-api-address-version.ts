import { createHash } from "node:crypto";
import {
  featureEnabled,
  type Component,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";

const releases = new Set(["kore-agent-runtime", "kore-agent-substrate"]);
const slice = "EndpointSlice default/kubernetes";
const markerLength = 16;
const addressesAndPorts =
  "jsonpath={range .endpoints[*]}{.addresses[*]} {end}{range .ports[*]}{.protocol}/{.port} {end}";

export async function kubernetesApiAddressVersion(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<string | undefined> {
  if (
    !releases.has(component.name) ||
    !featureEnabled(repository.environment, "agent-substrate")
  ) {
    return undefined;
  }
  const get = [
    "--context",
    repository.environment.kubeContext,
    "--namespace",
    "default",
    "get",
    "endpointslice/kubernetes",
  ];
  let found: string;
  try {
    ({ stdout: found } = await runner.run(
      "kubectl",
      [...get, "--ignore-not-found", "--output", addressesAndPorts],
      { capture: true },
    ));
  } catch (error) {
    throw new Error(
      `Cannot read ${slice}, which says if the Kubernetes API of ${component.name} has a new address: ${error instanceof Error ? error.message : String(error)}. Run \`kubectl ${get.join(" ")}\` to see the cause, then rerun.`,
    );
  }
  const facts = found.split(/\s+/).filter(Boolean).sort();
  const isPort = (fact: string) => fact.includes("/");
  if (!facts.some(isPort) || facts.every(isPort)) {
    throw new Error(
      `${slice} gives no address or no port of the Kubernetes API, and ${component.name} needs both, so ${component.name} was not installed. Run \`kubectl ${get.join(" ")}\`, repair the cluster, then run kore platform up --environment ${repository.environment.name} again.`,
    );
  }
  return createHash("sha256")
    .update(facts.join(" "))
    .digest("hex")
    .slice(0, markerLength);
}
