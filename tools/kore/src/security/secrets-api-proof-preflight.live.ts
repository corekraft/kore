import {
  proofContext,
  proofLabelSelector,
  proofPartOfKey,
  proofPartOfValue,
  type ProofNames,
} from "./secrets-api-proof.js";
import {
  expectOk,
  type ProofCluster,
} from "./secrets-api-proof-cluster.live.js";

export function namespaceIsProofs(namespaceJson: string): boolean {
  const parsed = JSON.parse(namespaceJson) as {
    metadata?: { labels?: Record<string, string> };
  };
  return parsed.metadata?.labels?.[proofPartOfKey] === proofPartOfValue;
}

export function unlabelledNamespaceRefusal(names: ProofNames): string {
  return `The namespace ${names.namespace} already exists in kore-local, and it does not carry the label ${proofLabelSelector}. The proof labels every namespace it makes, so this one is not the proof's, and the proof refuses to delete it. Check what it holds with kubectl --context ${proofContext} get all -n ${names.namespace}. Delete it by name only if nothing needs it, then run the proof again.`;
}

export function liveLockRefusal(): string {
  return `The objects of a stopped run carry the label ${proofLabelSelector}, and the proof removes them only under the live lock. This run does not hold that lock. Run \`mise run secrets-api-proof\`, which holds it, and it removes them first.`;
}

export async function preflight(
  cluster: ProofCluster,
  names: ProofNames,
): Promise<void> {
  const probe = await cluster.kubectl([
    "get",
    "namespace",
    names.namespace,
    "-o",
    "json",
  ]);
  if (probe.code === 0) {
    if (!namespaceIsProofs(probe.stdout)) {
      throw new Error(unlabelledNamespaceRefusal(names));
    }
    await clearStoppedRun(cluster, names, true);
    return;
  }
  if (!/NotFound/.test(probe.stderr)) {
    expectOk(
      probe,
      `read the namespace ${names.namespace}`,
      `Read the namespace by hand with kubectl --context ${proofContext} get namespace ${names.namespace}, then run the proof again.`,
    );
  }
  await clearStoppedRun(cluster, names, false);
}

async function clearStoppedRun(
  cluster: ProofCluster,
  names: ProofNames,
  namespaceLeft: boolean,
): Promise<void> {
  const listed = expectOk(
    await cluster.kubectl([
      "get",
      "clusterrolebinding",
      "-l",
      proofLabelSelector,
      "-o",
      "name",
    ]),
    "list the cluster role bindings that a stopped run left",
    `List them with kubectl --context ${proofContext} get clusterrolebinding -l ${proofLabelSelector}, then run the proof again.`,
  ).trim();
  if (!namespaceLeft && listed === "") {
    return;
  }
  if (process.env.KORE_RUN_LIVE !== "1") {
    throw new Error(liveLockRefusal());
  }
  if (namespaceLeft) {
    await deleteLabelled(cluster, ["delete", "namespace", names.namespace]);
  }
  if (listed !== "") {
    await deleteLabelled(cluster, [
      "delete",
      "clusterrolebinding",
      "-l",
      proofLabelSelector,
    ]);
  }
}

async function deleteLabelled(
  cluster: ProofCluster,
  args: readonly string[],
): Promise<void> {
  expectOk(
    await cluster.kubectl([...args, "--ignore-not-found", "--wait=true"]),
    `delete what a stopped run left with ${args.join(" ")}`,
    `Delete them by hand with kubectl --context ${proofContext} ${args.join(" ")}, then run the proof again.`,
  );
}
