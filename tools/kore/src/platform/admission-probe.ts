import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";

export interface AdmissionVerdict {
  admitted: boolean;
  detail: string;
}

const WEBHOOK_REFUSAL =
  /admission webhook|failed calling webhook|denied the request/i;

export function scope(repository: Repository, namespace: string): string[] {
  return [
    "--context",
    repository.environment.kubeContext,
    "--namespace",
    namespace,
  ];
}

export interface ProbeOptions {
  placement?: "container" | "initContainer";
  trusted?: string;
  serviceAccountName?: string;
}

export async function verdictOf(
  runner: Runner,
  args: string[],
  input?: string,
): Promise<AdmissionVerdict> {
  try {
    const result = await runner.run("kubectl", args, {
      capture: true,
      ...(input === undefined ? {} : { input }),
    });
    return { admitted: true, detail: result.stdout.trim() };
  } catch (error) {
    if (
      error instanceof CommandError &&
      WEBHOOK_REFUSAL.test(error.result.stderr)
    ) {
      return { admitted: false, detail: error.result.stderr.trim() };
    }
    throw error;
  }
}

export async function admissionVerdict(
  repository: Repository,
  runner: Runner,
  namespace: string,
  image: string,
  options: ProbeOptions = {},
): Promise<AdmissionVerdict> {
  const initial = options.placement === "initContainer";
  if (initial && options.trusted === undefined) {
    throw new Error(
      "an init container probe needs a `trusted` main container image so that only the probed image can cause a denial",
    );
  }
  const pod = {
    apiVersion: "v1",
    kind: "Pod",
    metadata: { name: `kore-admission-probe-${Date.now().toString(36)}` },
    spec: {
      restartPolicy: "Never",
      ...(options.serviceAccountName === undefined
        ? {}
        : { serviceAccountName: options.serviceAccountName }),
      containers: [{ name: "probe", image: initial ? options.trusted : image }],
      ...(initial ? { initContainers: [{ name: "init-probe", image }] } : {}),
    },
  };
  return await verdictOf(
    runner,
    [
      ...scope(repository, namespace),
      "create",
      "--dry-run=server",
      "--filename=-",
    ],
    JSON.stringify(pod),
  );
}

interface PodList {
  items?: {
    metadata?: { name?: string; deletionTimestamp?: string };
    spec?: { containers?: { image?: string }[] };
  }[];
}

export async function runningPodWithImage(
  repository: Repository,
  runner: Runner,
  namespace: string,
  image: string,
): Promise<string> {
  const { stdout } = await runner.run(
    "kubectl",
    [
      ...scope(repository, namespace),
      "get",
      "pods",
      "--field-selector=status.phase=Running",
      "--output=json",
    ],
    { capture: true },
  );
  const list = JSON.parse(stdout) as PodList;
  const name =
    list.items?.find(
      (pod) =>
        pod.metadata?.deletionTimestamp === undefined &&
        pod.spec?.containers?.[0]?.image === image,
    )?.metadata?.name ?? "";
  if (name === "") {
    throw new Error(
      `no Running pod of ${image} in namespace ${namespace}; run \`kore app up ${namespace} --environment ${repository.environment.name}\` first so a signed workload is running`,
    );
  }
  return name;
}

export async function ephemeralContainerVerdict(
  repository: Repository,
  runner: Runner,
  namespace: string,
  pod: string,
  image: string,
): Promise<AdmissionVerdict> {
  return await verdictOf(runner, [
    ...scope(repository, namespace),
    "patch",
    `pod/${pod}`,
    "--subresource=ephemeralcontainers",
    "--dry-run=server",
    "--patch",
    JSON.stringify({
      spec: { ephemeralContainers: [{ name: "probe", image }] },
    }),
  ]);
}

export async function deployedImage(
  repository: Repository,
  runner: Runner,
  namespace: string,
): Promise<string> {
  const { stdout } = await runner.run(
    "kubectl",
    [
      ...scope(repository, namespace),
      "get",
      "deployment",
      "--output=jsonpath={.items[0].spec.template.spec.containers[0].image}",
    ],
    { capture: true },
  );
  const image = stdout.trim();
  if (image === "") {
    throw new Error(
      `no workload Deployment in namespace ${namespace}; run \`kore app up ${namespace} --environment ${repository.environment.name}\` first so a kore-signed image exists to compare against`,
    );
  }
  return image;
}

function splitDigest(image: string): { repository: string; digest: string } {
  const at = image.indexOf("@sha256:");
  if (at === -1) {
    throw new Error(
      `${image} carries no sha256 digest; pass the digest-qualified image the workload runs`,
    );
  }
  return { repository: image.slice(0, at), digest: image.slice(at + 8) };
}

export function tagOnlyReference(image: string, tag = "kore-local"): string {
  return `${splitDigest(image).repository}:${tag}`;
}

export function modifiedDigestReference(image: string): string {
  const { repository, digest } = splitDigest(image);
  const last = digest.slice(-1);
  const replacement = last === "0" ? "1" : "0";
  return `${repository}@sha256:${digest.slice(0, -1)}${replacement}`;
}

export async function scaleDeployment(
  repository: Repository,
  runner: Runner,
  namespace: string,
  name: string,
  replicas: number,
): Promise<void> {
  await runner.run(
    "kubectl",
    [
      ...scope(repository, namespace),
      "scale",
      `deployment/${name}`,
      `--replicas=${replicas}`,
    ],
    { capture: true },
  );
}

export {
  publishSignedCopy,
  publishUntrustedCopies,
} from "./admission-probe-copies.js";
export type {
  ProbeDependencies,
  UntrustedImages,
} from "./admission-probe-copies.js";
