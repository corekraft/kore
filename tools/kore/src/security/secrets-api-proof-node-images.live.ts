import {
  openBaoImage,
  proofContext,
  proofNodeContainer,
  type ProofNames,
} from "./secrets-api-proof.js";
import {
  expectOk,
  type ProofCluster,
} from "./secrets-api-proof-cluster.live.js";

function openBaoWithoutTag(): string {
  return openBaoImage.replace(/:[^:/]+(?=@)/, "");
}

export function missingNodeImages(
  listing: string,
  names: ProofNames,
): string[] {
  const images = listing
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const own = `docker.io/${names.image}`;
  const openBaoRefs = [
    openBaoImage,
    openBaoWithoutTag(),
    `docker.io/${openBaoImage}`,
    `docker.io/${openBaoWithoutTag()}`,
  ];
  return [
    ...(images.includes(own) ? [] : [own]),
    ...(images.some((image) => openBaoRefs.includes(image))
      ? []
      : [openBaoImage]),
  ];
}

function missingNodeImagesError(
  names: ProofNames,
  missing: readonly string[],
): string {
  return `The node ${proofNodeContainer} has no image ${missing.join(", ")} after the k3d image import of ${names.image}. The proof made no object in the cluster, so a new start is possible. Read the node images with docker exec ${proofNodeContainer} ctr -n k8s.io images ls -q, then run the proof again.`;
}

export async function verifyNodeImages(
  cluster: ProofCluster,
  names: ProofNames,
): Promise<void> {
  const nodeListing = expectOk(
    await cluster.run("docker", [
      "exec",
      proofNodeContainer,
      "ctr",
      "-n",
      "k8s.io",
      "images",
      "ls",
      "-q",
    ]),
    `read the images of the node ${proofNodeContainer} after the k3d image import`,
    `Check that kore-local answers with kubectl --context ${proofContext} cluster-info, then run the proof again.`,
  );
  const missing = missingNodeImages(nodeListing, names);
  if (missing.length > 0) {
    throw new Error(missingNodeImagesError(names, missing));
  }
}
