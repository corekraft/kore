import type { Repository } from "./types.js";

export const koreLocalSubstrateFlags = [
  "agent-substrate",
  "agent-runtime-service",
] as const;

const koreLocalCluster = "kore-local";

export function koreLocalSubstrateErrors(repository: Repository): string[] {
  const { environment } = repository;
  if (
    environment.name !== "local" ||
    environment.k3d?.clusterName === koreLocalCluster
  ) {
    return [];
  }
  const cluster = environment.k3d?.clusterName ?? "unnamed";
  return koreLocalSubstrateFlags
    .filter((flag) => environment.features?.[flag] === true)
    .map(
      (flag) =>
        `flag ${flag} is on in the local environment, but its k3d cluster is ${cluster}; only the kore-local cluster takes ${flag}. To fix: turn ${flag} off in the local overlay, or name the cluster kore-local.`,
    );
}
