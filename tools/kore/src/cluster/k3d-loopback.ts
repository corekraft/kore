import type { Environment } from "../config/index.js";
import { featureEnabled } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { Binding, PortMappings } from "./k3d-drift.js";

type LoopbackEnvironment = Pick<Environment, "features" | "k3d">;

const loopbackClusterName = "kore-local";
const agentSubstrateFlag = "agent-substrate";
const ipv4Loopback = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function loopbackCheckApplies(environment: LoopbackEnvironment): boolean {
  return (
    environment.k3d?.clusterName === loopbackClusterName &&
    featureEnabled(environment, agentSubstrateFlag)
  );
}

function isLoopback(address: string | undefined): boolean {
  if (address === undefined || address === "") {
    return false;
  }
  if (address === "::1") {
    return true;
  }
  const octets = ipv4Loopback.exec(address)?.slice(1);
  return octets !== undefined && octets.every((octet) => Number(octet) <= 255);
}

export async function refuseNonLoopbackPorts(
  environment: LoopbackEnvironment,
  runner: Runner,
): Promise<void> {
  if (!loopbackCheckApplies(environment)) {
    return;
  }
  const problems: string[] = [];
  for (const container of await runningContainers(runner)) {
    const mappings = await portBindings(runner, container);
    for (const [containerPort, bindings] of Object.entries(mappings)) {
      for (const binding of bindings ?? []) {
        if (!isLoopback(binding.HostIp)) {
          problems.push(nonLoopbackProblem(container, containerPort, binding));
        }
      }
    }
  }
  if (problems.length > 0) {
    throw new Error(
      `k3d cluster ${loopbackClusterName} publishes ports on an address that is not loopback; each must be 127.0.0.0/8 or ::1: ${problems.join("; ")}. Run \`kore local down --prune\` then \`kore local up\` to recreate the cluster from its overlay.`,
    );
  }
}

function nonLoopbackProblem(
  container: string,
  containerPort: string,
  binding: Binding,
): string {
  const address = binding.HostIp ? binding.HostIp : "an empty address";
  return `container ${container} publishes host port ${binding.HostPort ?? "unknown"} (container port ${containerPort}) on ${address}`;
}

async function runningContainers(runner: Runner): Promise<string[]> {
  const stdout = await dockerRead(
    runner,
    [
      "ps",
      "--filter",
      `label=k3d.cluster=${loopbackClusterName}`,
      "--format",
      "{{.Names}}",
    ],
    (cause) =>
      `the running containers of kore-local cannot be listed to check their port bindings; check that Docker is running. Cause: ${cause}`,
  );
  return stdout
    .split("\n")
    .map((name) => name.trim())
    .filter((name) => name !== "");
}

async function portBindings(
  runner: Runner,
  container: string,
): Promise<PortMappings> {
  const stdout = await dockerRead(
    runner,
    ["inspect", "--format", "{{json .NetworkSettings.Ports}}", container],
    (cause) =>
      `docker inspect ${container} failed, so its port bindings cannot be read, and an unread binding counts as not loopback; check that Docker is running and that the container exists. Cause: ${cause}`,
  );
  let mappings: unknown;
  try {
    mappings = JSON.parse(stdout);
  } catch (error) {
    throw new Error(
      `docker inspect ${container} printed output that is not JSON, so its port bindings cannot be read: ${stdout.slice(0, 80)}; run \`docker inspect ${container}\` to see its bindings`,
      { cause: error },
    );
  }
  return (mappings ?? {}) as PortMappings;
}

async function dockerRead(
  runner: Runner,
  args: string[],
  refusal: (cause: string) => string,
): Promise<string> {
  try {
    return (await runner.run("docker", args, { capture: true })).stdout;
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(refusal(cause), { cause: error });
  }
}
