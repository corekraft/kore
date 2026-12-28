import { kubectlJson, type ClusterReads } from "./substrate-cluster.js";
import type { ClosedProof } from "./substrate-start.js";

export const apiServerDeployment = "ate-api-server";
export const storePodName = "ate-golden-store-0";
export const substrateNamespace = "ate-system";
const ownersPrefix = "--authz-bootstrap-owners=";

interface PodSpec {
  spec?: {
    containers?: { name?: unknown; args?: unknown[] }[];
    volumes?: { name?: unknown; secret?: { items?: { key?: unknown }[] } }[];
  };
}

export async function readClosedProofFromCluster(
  reads: ClusterReads,
): Promise<ClosedProof> {
  const apiPods = (await kubectlJson(reads, [
    "get",
    "pods",
    "-n",
    substrateNamespace,
    "-l",
    `app=${apiServerDeployment}`,
  ])) as { items?: PodSpec[] };
  const owners = new Set<string>();
  for (const pod of apiPods.items ?? []) {
    for (const container of pod.spec?.containers ?? []) {
      if (container.name !== apiServerDeployment) {
        continue;
      }
      for (const arg of container.args ?? []) {
        if (typeof arg === "string" && arg.startsWith(ownersPrefix)) {
          owners.add(arg.slice(ownersPrefix.length));
        }
      }
    }
  }
  const store = (await kubectlJson(reads, [
    "get",
    "pod",
    storePodName,
    "-n",
    substrateNamespace,
  ])) as PodSpec;
  const rights = store.spec?.volumes?.find(
    (volume) => volume.name === "rights",
  );
  if (rights === undefined) {
    throw new Error(
      `The store pod ${storePodName} has no rights volume, so the start cannot prove the closed identities file. The sandbox API stays off. Read the pod with kubectl --context ${reads.kubeContext} describe pod ${storePodName} --namespace ${substrateNamespace}. Then run kore platform up --environment local again.`,
    );
  }
  const keys = (rights.secret?.items ?? []).map((item) => item.key);
  return {
    owners: [...owners],
    storeMountsClosedFile:
      keys.includes("s3-closed.json") && !keys.includes("s3-open.json"),
  };
}
