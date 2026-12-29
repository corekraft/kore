import {
  expectOk,
  redactValues,
  type ProofCluster,
} from "./secrets-api-proof-cluster.live.js";
import { proofContext, type ProofNames } from "./secrets-api-proof.js";
import { verifyNodeImages } from "./secrets-api-proof-node-images.live.js";

const tokenPattern =
  /\b(?:eyJ[\w-]+\.[\w-]+\.[\w-]+|hvs\.[\w-]+|(?<![\w./-])[sbr]\.[\w-]{24,})\b/g;

export interface ProofState {
  namespace: boolean;
  binding: boolean;
  hostImage: boolean;
  nodeImage: boolean;
}

export async function buildImage(
  cluster: ProofCluster,
  root: string,
  names: ProofNames,
  state: ProofState,
): Promise<void> {
  expectOk(
    await cluster.run(
      "docker",
      [
        "build",
        "--file",
        "apps/secrets-api/Dockerfile",
        "--tag",
        names.image,
        ".",
      ],
      { cwd: root },
    ),
    "docker build of the secrets API image from apps/secrets-api/Dockerfile",
    `Build the image by hand with docker build --file apps/secrets-api/Dockerfile from ${root}, fix the cause above, then run the proof again.`,
  );
  state.hostImage = true;
  expectOk(
    await cluster.run("k3d", [
      "image",
      "import",
      names.image,
      "--cluster",
      "kore-local",
    ]),
    "load the secrets API image into kore-local",
    `Check that the cluster answers with kubectl --context ${proofContext} cluster-info, then run the proof again.`,
  );
  state.nodeImage = true;
  await verifyNodeImages(cluster, names);
}

export function redactDiagnosis(
  text: string,
  values: readonly string[],
): string {
  return redactValues(text, values).replace(tokenPattern, "[redacted]");
}

async function readForDiagnosis(
  cluster: ProofCluster,
  args: readonly string[],
): Promise<string> {
  try {
    const result = await cluster.kubectl(args);
    const text = result.stdout.trim() || result.stderr.trim();
    if (result.code !== 0) {
      return `failed (${result.code}): ${text || "no output"}`;
    }
    return text || "no output";
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return `failed: ${reason}`;
  }
}

function reportRead(report: (line: string) => void, line: string): void {
  try {
    report(line);
  } catch {
    return;
  }
}

export async function reportDeploymentDiagnosis(
  cluster: ProofCluster,
  names: ProofNames,
  deployment: string,
  report: (line: string) => void,
  values: readonly string[],
): Promise<void> {
  const reads = [
    {
      label: `describe deployment ${deployment} in namespace ${names.namespace}`,
      args: ["-n", names.namespace, "describe", "deployment", deployment],
    },
    {
      label: `describe the pods of deployment ${deployment} in namespace ${names.namespace}`,
      args: [
        "-n",
        names.namespace,
        "describe",
        "pods",
        "-l",
        `app.kubernetes.io/name=${deployment}`,
      ],
    },
    {
      label: `events of namespace ${names.namespace}`,
      args: ["-n", names.namespace, "get", "events"],
    },
  ];
  for (const read of reads) {
    const text = await readForDiagnosis(cluster, read.args);
    reportRead(report, `${read.label}: ${redactDiagnosis(text, values)}`);
  }
}
