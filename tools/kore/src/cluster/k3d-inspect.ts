import { CommandError, type Runner } from "../runtime/index.js";
import type { PortMappings } from "./k3d-drift.js";

export function loadBalancerContainer(clusterName: string): string {
  return `k3d-${clusterName}-serverlb`;
}

export async function inspectPortMappings(
  runner: Runner,
  clusterName: string,
): Promise<PortMappings | undefined> {
  const args = [
    "inspect",
    "--format",
    "{{json .NetworkSettings.Ports}}",
    loadBalancerContainer(clusterName),
  ];
  let stdout: string;
  try {
    ({ stdout } = await runner.run("docker", args, { capture: true }));
  } catch (error) {
    if (error instanceof CommandError) {
      return undefined;
    }
    throw error;
  }
  let mappings: unknown;
  try {
    mappings = JSON.parse(stdout);
  } catch (error) {
    throw new Error(
      `docker ${args.join(" ")} printed unreadable output, not JSON: ${stdout.slice(0, 80)}`,
      { cause: error },
    );
  }
  return (mappings ?? {}) as PortMappings;
}

export interface NodeMount {
  Type?: string;
  Name?: string;
  Destination?: string;
}

export type NodeMounts =
  { readable: true; mounts: NodeMount[] } | { readable: false; reason: string };

export async function inspectNodeMounts(
  runner: Runner,
  node: string,
): Promise<NodeMounts> {
  let stdout: string;
  try {
    ({ stdout } = await runner.run("docker", ["inspect", node], {
      capture: true,
    }));
  } catch (error) {
    if (error instanceof CommandError) {
      return {
        readable: false,
        reason: error.result.stderr.trim() || error.message,
      };
    }
    throw error;
  }
  let inspected: unknown;
  try {
    inspected = JSON.parse(stdout);
  } catch (error) {
    throw new Error(
      `docker inspect ${node} printed unreadable output, not JSON: ${stdout.slice(0, 80)}`,
      { cause: error },
    );
  }
  if (!Array.isArray(inspected)) {
    throw new Error(
      `docker inspect ${node} printed unreadable output: expected a JSON list`,
    );
  }
  const [container] = inspected as { Mounts?: NodeMount[] }[];
  return { readable: true, mounts: container?.Mounts ?? [] };
}
