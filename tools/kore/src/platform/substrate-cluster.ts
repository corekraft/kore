import { CommandError, type Runner } from "../runtime/index.js";
import type { SubstrateStartPorts } from "./substrate-start.js";
import {
  noMoreActorsThanRecords,
  noSignIn,
  noneSuspended,
  parseRecordFacts,
  type RecordFacts,
} from "./substrate-records.js";

export const recordsClaimName = "agent-runtime-records";
export const snapshotsDirectory = "/var/lib/ate/snapshots";

export interface ClusterReads {
  runner: Runner;
  kubeContext: string;
}

interface VolumeSpec {
  spec?: {
    local?: { path?: unknown };
    hostPath?: { path?: unknown };
    nodeAffinity?: {
      required?: {
        nodeSelectorTerms?: {
          matchExpressions?: { key?: unknown; values?: unknown[] }[];
        }[];
      };
    };
  };
}

export async function kubectl(
  reads: ClusterReads,
  args: string[],
): Promise<string> {
  const { stdout } = await reads.runner.run(
    "kubectl",
    ["--context", reads.kubeContext, ...args],
    { capture: true },
  );
  return stdout;
}

export async function kubectlJson(
  reads: ClusterReads,
  args: string[],
): Promise<unknown> {
  return JSON.parse(await kubectl(reads, [...args, "-o", "json"]));
}

export function notFound(error: unknown): boolean {
  return (
    error instanceof CommandError && /\(NotFound\)/.test(error.result.stderr)
  );
}

function volumeLocation(
  volume: VolumeSpec,
  name: string,
  context: string,
): { path: string; node: string } {
  const path = volume.spec?.local?.path ?? volume.spec?.hostPath?.path;
  if (typeof path !== "string") {
    throw new Error(
      `The volume ${name} names no local or host path, so the start cannot find the records. The start counts the records as not true. Repair it by giving the volume a local or hostPath path. Check the volume with kubectl --context ${context} describe pv ${name}, then run kore platform up --environment local again.`,
    );
  }
  const terms = volume.spec?.nodeAffinity?.required?.nodeSelectorTerms ?? [];
  const node = terms
    .flatMap((term) => term.matchExpressions ?? [])
    .find((expression) => expression.key === "kubernetes.io/hostname")
    ?.values?.[0];
  if (typeof node !== "string") {
    throw new Error(
      `The volume ${name} names no node with kubernetes.io/hostname in its nodeAffinity, so the start cannot read the records on the node. Run kubectl --context ${context} get pv ${name} -o yaml to see its nodeAffinity, then run kore platform up --environment local again.`,
    );
  }
  return { path, node };
}

export async function directoryEntries(
  reads: ClusterReads,
  node: string,
  path: string,
  missing: "empty" | "refuse",
): Promise<string[]> {
  try {
    const { stdout } = await reads.runner.run(
      "docker",
      ["exec", node, "ls", "-A", path],
      { capture: true },
    );
    return stdout
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  } catch (error) {
    if (
      error instanceof CommandError &&
      /No such file or directory/.test(error.result.stderr)
    ) {
      if (missing === "empty") {
        return [];
      }
      throw new Error(
        `The directory ${path} does not exist on the node ${node}, so the start cannot read it. The start counts the condition as not true. Repair the mount so that the volume of the records names a folder that exists on the node. List the volumes with kubectl --context ${reads.kubeContext} get pv to find the volume of the records, and describe the node with kubectl --context ${reads.kubeContext} describe node ${node}. Then run kore platform up --environment local again.`,
      );
    }
    throw error;
  }
}

export async function serviceRecords(
  reads: ClusterReads,
  namespace: string,
): Promise<RecordFacts[]> {
  let claim: { spec?: { volumeName?: unknown } };
  try {
    claim = (await kubectlJson(reads, [
      "get",
      "pvc",
      recordsClaimName,
      "-n",
      namespace,
    ])) as typeof claim;
  } catch (error) {
    if (notFound(error)) {
      return [];
    }
    throw error;
  }
  const volumeName = claim.spec?.volumeName;
  if (typeof volumeName !== "string") {
    throw new Error(
      `The claim ${recordsClaimName} in ${namespace} names no volume yet, so the start counts the records as not true. Repair it by letting the claim bind to a volume. Check the claim with kubectl --context ${reads.kubeContext} describe pvc ${recordsClaimName} --namespace ${namespace}, then run kore platform up --environment local again.`,
    );
  }
  const volume = (await kubectlJson(reads, [
    "get",
    "pv",
    volumeName,
  ])) as VolumeSpec;
  const { path, node } = volumeLocation(volume, volumeName, reads.kubeContext);
  const files = (await directoryEntries(reads, node, path, "refuse")).filter(
    (name) => name.endsWith(".json"),
  );
  const logs = `kubectl --context ${reads.kubeContext} logs deployment/agent-runtime --namespace ${namespace}`;
  const facts: RecordFacts[] = [];
  for (const file of files) {
    const { stdout } = await reads.runner.run(
      "docker",
      ["exec", node, "cat", `${path}/${file}`],
      { capture: true },
    );
    facts.push(parseRecordFacts(stdout, file, logs));
  }
  return facts;
}

export async function nodeNames(reads: ClusterReads): Promise<string[]> {
  const list = (await kubectlJson(reads, ["get", "nodes"])) as {
    items?: { metadata?: { name?: unknown } }[];
  };
  return (list.items ?? []).map((item) => {
    const name = item.metadata?.name;
    if (typeof name !== "string") {
      throw new Error(
        `A node of the cluster has no name, so the start cannot read its snapshots. Run kubectl --context ${reads.kubeContext} get nodes -o yaml to see the node with no metadata.name, then run kore platform up --environment local again.`,
      );
    }
    return name;
  });
}

export const actorsDirectory = "/var/lib/ate/actors";

export async function actorDirectoryCount(
  reads: ClusterReads,
): Promise<number> {
  let count = 0;
  for (const node of await nodeNames(reads)) {
    count += (await directoryEntries(reads, node, actorsDirectory, "empty"))
      .length;
  }
  return count;
}

export function clusterConditions(
  reads: ClusterReads,
  namespace: string,
): SubstrateStartPorts["conditions"] {
  return {
    "no actor has a sign-in": async () => {
      const records = await serviceRecords(reads, namespace);
      return (
        noSignIn(records) &&
        noMoreActorsThanRecords(await actorDirectoryCount(reads), records)
      );
    },
    "no actor has the state suspended": async () =>
      noneSuspended(await serviceRecords(reads, namespace)),
    "no local snapshot waits for an upload": async () => {
      for (const node of await nodeNames(reads)) {
        if (
          (await directoryEntries(reads, node, snapshotsDirectory, "empty"))
            .length > 0
        ) {
          return false;
        }
      }
      return true;
    },
  };
}
