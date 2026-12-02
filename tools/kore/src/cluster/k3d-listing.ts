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
import { inspectPortMappings, loadBalancerContainer } from "./k3d-inspect.js";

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
