import { createHash } from "node:crypto";
import {
  featureEnabled,
  type Component,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";

const serviceRelease = "kore-agent-runtime";
const markerLength = 16;
const addressesAndPorts =
  "jsonpath={range .endpoints[*]}{.addresses[*]} {end}{range .ports[*]}{.protocol}/{.port} {end}";

export async function kubernetesApiAddressVersion(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<string | undefined> {
  if (
    component.name !== serviceRelease ||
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
      `Cannot read EndpointSlice default/kubernetes, which says if the Kubernetes API of ${serviceRelease} has a new address: ${error instanceof Error ? error.message : String(error)}. Run \`kubectl ${get.join(" ")}\` to see the cause, then rerun.`,
    );
  }
  const facts = found.split(/\s+/).filter(Boolean).sort();
  return facts.length === 0
    ? undefined
    : createHash("sha256")
        .update(facts.join(" "))
        .digest("hex")
        .slice(0, markerLength);
}
