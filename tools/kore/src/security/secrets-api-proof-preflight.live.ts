import {
  proofContext,
  proofLabelSelector,
  proofPartOfKey,
  type ProofNames,
} from "./secrets-api-proof.js";
import {
  expectOk,
  type ProofCluster,
  type ProofFiles,
} from "./secrets-api-proof-cluster.live.js";
import {
  noLeftovers,
  planLeftovers,
  removeLeftovers,
} from "./secrets-api-proof-leftovers.live.js";

export interface PreflightClean {
  root: string;
  files: ProofFiles;
}

export function namespaceIsProofs(
  namespaceJson: string,
  namespace: string,
): boolean {
  const parsed = JSON.parse(namespaceJson) as {
    metadata?: { labels?: Record<string, string> };
  };
  return parsed.metadata?.labels?.[proofPartOfKey] === namespace;
}

export function existingNamespaceRefusal(names: ProofNames): string {
  return `The namespace ${names.namespace} already exists in kore-local. The proof refuses to start while the namespace exists and never removes a namespace. Check what it holds with kubectl --context ${proofContext} get all -n ${names.namespace}, ask the lead what to do with it, then run the proof again.`;
}

export function unlabelledNamespaceRefusal(names: ProofNames): string {
  return `The namespace ${names.namespace} already exists in kore-local, and it does not carry the label ${proofLabelSelector(names.namespace)}. The proof labels every namespace it makes, so this one is not the proof's. The proof refuses to start while the namespace exists and never removes a namespace. Check what it holds with kubectl --context ${proofContext} get all -n ${names.namespace}, ask the lead what to do with it, then run the proof again.`;
}

export function liveLockRefusal(): string {
  return `A stopped run left objects, images or run files that the proof removes only under the live lock, and this run does not hold that lock. Run \`mise run secrets-api-proof\`, which holds the lock and removes them first.`;
}

export async function preflight(
  cluster: ProofCluster,
  names: ProofNames,
  clean: PreflightClean,
): Promise<void> {
  const probe = await cluster.kubectl([
    "get",
    "namespace",
    names.namespace,
    "-o",
    "json",
  ]);
  if (probe.code === 0) {
    if (!namespaceIsProofs(probe.stdout, names.namespace)) {
      throw new Error(unlabelledNamespaceRefusal(names));
    }
    throw new Error(existingNamespaceRefusal(names));
  }
  if (!/NotFound/.test(probe.stderr)) {
    expectOk(
      probe,
      `read the namespace ${names.namespace}`,
      `Read the namespace by hand with kubectl --context ${proofContext} get namespace ${names.namespace}, then run the proof again.`,
    );
  }
  const bindings = await listedBindings(cluster, names.namespace);
  const leftovers = await planLeftovers(
    cluster,
    names,
    clean.root,
    clean.files,
  );
  if (bindings === "" && noLeftovers(leftovers)) {
    return;
  }
  if (process.env.KORE_RUN_LIVE !== "1") {
    throw new Error(liveLockRefusal());
  }
  if (bindings !== "") {
    await deleteLabelled(cluster, [
      "delete",
      "clusterrolebinding",
      "-l",
      proofLabelSelector(names.namespace),
    ]);
  }
  await removeLeftovers(cluster, clean.files, leftovers);
}

async function listedBindings(
  cluster: ProofCluster,
  namespace: string,
): Promise<string> {
  const selector = proofLabelSelector(namespace);
  return expectOk(
    await cluster.kubectl([
      "get",
      "clusterrolebinding",
      "-l",
      selector,
      "-o",
      "name",
    ]),
    "list the cluster role bindings that a stopped run left",
    `List them with kubectl --context ${proofContext} get clusterrolebinding -l ${selector}, then run the proof again.`,
  ).trim();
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
