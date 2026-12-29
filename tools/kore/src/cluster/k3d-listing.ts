import type { Environment, K3dCluster } from "../config/index.js";
import { driftListingMappingsFlag, featureEnabled } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  differsMessage,
  drift,
  listingReportsMappings,
  type PortMappings,
  unmappedMessage,
  unreadableMessage,
  unreadablePorts,
} from "./k3d-drift.js";
import {
  inspectNodeMounts,
  inspectPortMappings,
  loadBalancerContainer,
  type NodeMount,
} from "./k3d-inspect.js";

async function listingMappings(
  runner: Runner,
  cluster: K3dCluster,
  entry: Record<string, unknown>,
  mappingsFlag: boolean,
): Promise<PortMappings | undefined> {
  const missing = mappingsFlag && !listingReportsMappings(entry);
  if (!missing && unreadablePorts(entry, cluster).length === 0) {
    return undefined;
  }
  const inspected = await inspectPortMappings(runner, cluster.clusterName);
  if (missing && inspected === undefined) {
    throw new Error(
      unmappedMessage(
        cluster.clusterName,
        loadBalancerContainer(cluster.clusterName),
      ),
    );
  }
  return inspected;
}

export async function refuseDrift(
  runner: Runner,
  environment: Environment,
  cluster: K3dCluster,
  entry: Record<string, unknown>,
): Promise<void> {
  const { clusterName } = cluster;
  const mappingsFlag = featureEnabled(environment, driftListingMappingsFlag);
  const inspected = await listingMappings(runner, cluster, entry, mappingsFlag);
  const unreadable = unreadablePorts(entry, cluster, inspected);
  if (unreadable.length > 0) {
    throw new Error(
      unreadableMessage(
        clusterName,
        loadBalancerContainer(clusterName),
        unreadable,
        mappingsFlag,
      ),
    );
  }
  const differences = drift(entry, cluster, inspected, mappingsFlag);
  if (differences.length > 0) {
    throw new Error(differsMessage(clusterName, differences));
  }
}

interface SubstrateVolume {
  name: string;
  destination: string;
}

function substrateVolumes(clusterName: string): SubstrateVolume[] {
  return ["ate", "atelet"].map((folder) => ({
    name: `k3d-${clusterName}-${folder}`,
    destination: `/var/lib/${folder}`,
  }));
}

export function substrateVolumeArgs(clusterName: string): string[] {
  return substrateVolumes(clusterName).flatMap(({ name, destination }) => [
    "--volume",
    `${name}:${destination}@all`,
  ]);
}

function mountsVolume(mounts: NodeMount[], volume: SubstrateVolume): boolean {
  return mounts.some(
    (mount) =>
      mount.Type === "volume" &&
      mount.Name === volume.name &&
      mount.Destination === volume.destination,
  );
}

export async function refuseMissingSubstrateVolumes(
  environment: Environment,
  runner: Runner,
  entry: Record<string, unknown> | undefined,
): Promise<void> {
  const cluster = environment.k3d;
  if (
    entry === undefined ||
    cluster === undefined ||
    !featureEnabled(environment, "agent-substrate")
  ) {
    return;
  }
  const serverNodes = Array.from(
    { length: cluster.servers ?? 1 },
    (_, index) => `k3d-${cluster.clusterName}-server-${index}`,
  );
  const missing: string[] = [];
  const unreadable: string[] = [];
  for (const node of serverNodes) {
    const inspected = await inspectNodeMounts(runner, node);
    if (!inspected.readable) {
      unreadable.push(`${node} (${inspected.reason})`);
      continue;
    }
    for (const volume of substrateVolumes(cluster.clusterName)) {
      if (!mountsVolume(inspected.mounts, volume)) {
        missing.push(`${volume.name} at ${volume.destination} on ${node}`);
      }
    }
  }
  if (unreadable.length > 0) {
    throw new Error(
      `docker inspect could not read ${unreadable.join(", ")}, so the Substrate volumes of k3d cluster ${cluster.clusterName} cannot be checked. Nothing was changed. To fix: check that Docker is running, then rerun \`kore cluster up --environment ${environment.name}\``,
    );
  }
  if (missing.length > 0) {
    throw new Error(
      `k3d cluster ${cluster.clusterName} does not mount ${missing.join(", ")}. Nothing was changed. To fix: delete the cluster and make it again: run \`kore cluster destroy --environment ${environment.name} --yes --purge-data\`, then \`kore cluster up --environment ${environment.name}\`. This deletes the databases and all data of the cluster.`,
    );
  }
}

export function runningListingChecked(environment: Environment): boolean {
  return (
    featureEnabled(environment, driftListingMappingsFlag) ||
    featureEnabled(environment, "agent-substrate")
  );
}

export async function checkRunning(
  runner: Runner,
  environment: Environment,
  cluster: K3dCluster,
  entry: Record<string, unknown>,
): Promise<void> {
  await refuseMissingSubstrateVolumes(environment, runner, entry);
  if (featureEnabled(environment, driftListingMappingsFlag)) {
    await refuseDrift(runner, environment, cluster, entry);
  }
}
