import type { Repository } from "../config/index.js";
import { assertExpectedCluster, retainedResources } from "../cluster/index.js";
import { deployedImage } from "./deployed.js";
import { lockedImageForStatus } from "./image-source.js";
import { platformStatus } from "../platform/index.js";
import type { Runner } from "../runtime/index.js";

const admissionComponents = ["oci-registry", "policy-controller"] as const;

async function degradedAdmission(
  repository: Repository,
  runner: Runner,
): Promise<{ component: string; namespace: string; detail: string }[]> {
  const components = await platformStatus(
    repository,
    runner,
    admissionComponents,
  );
  return components
    .filter(({ status }) => status !== "ready")
    .map(({ name, namespace, detail }) => ({
      component: name,
      namespace,
      detail,
    }));
}

export async function appStatus(
  repository: Repository,
  runner: Runner,
  name: string,
): Promise<Record<string, unknown>> {
  await assertExpectedCluster(repository, runner);
  const image = await lockedImageForStatus(repository, name);
  const resources = await runner.run(
    "helm",
    [
      "status",
      `${name}-resources`,
      `--namespace=${name}`,
      "--kube-context",
      repository.environment.kubeContext,
      "--output",
      "json",
    ],
    { capture: true },
  );
  const workload = await runner.run(
    "helm",
    [
      "status",
      name,
      `--namespace=${name}`,
      "--kube-context",
      repository.environment.kubeContext,
      "--output",
      "json",
    ],
    { capture: true },
  );
  const degraded: { component: string; namespace: string; detail: string }[] =
    await degradedAdmission(repository, runner);
  return {
    name,
    status: degraded.length ? "degraded" : "ready",
    degraded,
    image,
    deployed: await deployedImage(repository, runner, name, image),
    resources: JSON.parse(resources.stdout),
    workload: JSON.parse(workload.stdout),
  };
}

export interface AppDownReport {
  retained: string[];
  warnings: string[];
}

export async function appDown(
  repository: Repository,
  runner: Runner,
  name: string,
): Promise<AppDownReport> {
  await assertExpectedCluster(repository, runner);
  await runner.run(
    "helm",
    [
      "uninstall",
      name,
      `--namespace=${name}`,
      "--kube-context",
      repository.environment.kubeContext,
      "--ignore-not-found",
      "--wait",
      "--timeout=10m",
    ],
    { capture: false },
  );
  try {
    return {
      retained: await retainedResources(repository, runner, name),
      warnings: [],
    };
  } catch (error) {
    return {
      retained: [],
      warnings: [
        `could not list retained data in namespace ${name}: ${error instanceof Error ? error.message : String(error)}. The workload was uninstalled; check retained claims with kubectl before destroying anything.`,
      ],
    };
  }
}
