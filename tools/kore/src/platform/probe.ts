import type { Component, Repository } from "../config/index.js";
import { readinessGatedOff } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

export { externalDnsSecretVersion } from "./external-dns-token.js";
export { kubernetesApiAddressVersion } from "./kubernetes-api-address-version.js";
export { rolloutLabelArgs } from "./rollout-label.js";
export { substrateSetupVersion } from "./substrate-setup-version.js";

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function releaseStatusOf(stdout: string): string | undefined {
  const parsed = JSON.parse(stdout) as {
    info?: { status?: string | { status?: string } };
  };
  return typeof parsed.info?.status === "string"
    ? parsed.info.status
    : parsed.info?.status?.status;
}

export async function helmReleaseStatus(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<string | undefined> {
  const release = await runner.run(
    "helm",
    [
      "status",
      component.name,
      "--namespace",
      component.namespace,
      "--kube-context",
      repository.environment.kubeContext,
      "--output",
      "json",
    ],
    { capture: true },
  );
  return releaseStatusOf(release.stdout);
}

export async function assertOwnedCrdsExist(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<void> {
  const waited = component.ownsCRDs.filter(
    (crd) =>
      !readinessGatedOff(repository.environment, component, `crd/${crd}`),
  );
  for (const crd of waited) {
    await runner.run(
      "kubectl",
      [
        "--context",
        repository.environment.kubeContext,
        "get",
        `crd/${crd}`,
        "-o",
        "name",
      ],
      { capture: true },
    );
  }
}
