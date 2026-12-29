import { join } from "node:path";
import {
  proofContext,
  proofNamespacePrefix,
  proofNodeContainer,
  type ProofNames,
} from "./secrets-api-proof.js";
import {
  expectOk,
  type ProofCluster,
  type ProofFiles,
} from "./secrets-api-proof-cluster.live.js";

export interface Leftovers {
  hostImages: string[];
  nodeImages: string[];
  runFiles: string[];
}

const reportFolder = ".kore/report";
const resultSuffix = ".json";
const pictureFile = /\.(png|jpe?g|gif|webp|svg)$/i;
const keyOrTokenText =
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|\beyJ[\w-]+\.[\w-]+\.[\w-]+|\bhvs\.[\w-]+|(?<![\w./-])[sbr]\.[\w-]{24,}/;

export function holdsKeyOrToken(text: string): boolean {
  return keyOrTokenText.test(text);
}

export function isKeptRunFile(name: string): boolean {
  const isResult =
    name.startsWith(proofNamespacePrefix) && name.endsWith(resultSuffix);
  return isResult || pictureFile.test(name);
}

export function refsWithPrefix(listing: string, prefix: string): string[] {
  return listing
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith(prefix));
}

export function noLeftovers(leftovers: Leftovers): boolean {
  return (
    leftovers.hostImages.length === 0 &&
    leftovers.nodeImages.length === 0 &&
    leftovers.runFiles.length === 0
  );
}

async function imagesOf(
  cluster: ProofCluster,
  names: ProofNames,
): Promise<Pick<Leftovers, "hostImages" | "nodeImages">> {
  const hostListing = expectOk(
    await cluster.run("docker", [
      "image",
      "ls",
      "--format",
      "{{.Repository}}:{{.Tag}}",
    ]),
    "list the host images",
    `List them with docker image ls, then run the proof again.`,
  );
  const nodeListing = expectOk(
    await cluster.run("docker", [
      "exec",
      proofNodeContainer,
      "ctr",
      "--namespace",
      "k8s.io",
      "images",
      "ls",
      "-q",
    ]),
    "list the node images",
    `Check that kore-local answers with kubectl --context ${proofContext} cluster-info, then run the proof again.`,
  );
  return {
    hostImages: refsWithPrefix(hostListing, `${names.imageRepository}:`),
    nodeImages: refsWithPrefix(
      nodeListing,
      `docker.io/${names.imageRepository}:`,
    ),
  };
}

async function runFilesOf(root: string, files: ProofFiles): Promise<string[]> {
  const reportPath = join(root, reportFolder);
  const runDirs = (await files.entries(reportPath)).filter(
    (entry) => entry.directory && entry.name.startsWith(proofNamespacePrefix),
  );
  const found: string[] = [];
  for (const runDir of runDirs) {
    const folder = join(reportPath, runDir.name);
    for (const entry of await files.entries(folder)) {
      if (entry.directory || isKeptRunFile(entry.name)) {
        continue;
      }
      const path = join(folder, entry.name);
      if (holdsKeyOrToken(await files.read(path))) {
        found.push(path);
      }
    }
  }
  return found;
}

export async function planLeftovers(
  cluster: ProofCluster,
  names: ProofNames,
  root: string,
  files: ProofFiles,
): Promise<Leftovers> {
  const images = await imagesOf(cluster, names);
  return { ...images, runFiles: await runFilesOf(root, files) };
}

export async function removeLeftovers(
  cluster: ProofCluster,
  files: ProofFiles,
  leftovers: Leftovers,
): Promise<void> {
  for (const ref of leftovers.hostImages) {
    expectOk(
      await cluster.run("docker", ["image", "rm", ref]),
      `remove the host image ${ref} that a stopped run left`,
      `Remove it by hand with docker image rm ${ref}, then run the proof again.`,
    );
  }
  for (const ref of leftovers.nodeImages) {
    expectOk(
      await cluster.run("docker", [
        "exec",
        proofNodeContainer,
        "ctr",
        "--namespace",
        "k8s.io",
        "images",
        "rm",
        ref,
      ]),
      `remove the node image ${ref} that a stopped run left`,
      `Remove it by hand from the containerd of ${proofNodeContainer}, then run the proof again.`,
    );
  }
  for (const path of leftovers.runFiles) {
    await files.removeFile(path);
  }
}
