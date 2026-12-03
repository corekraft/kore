import {
  featureEnabled,
  releaseOwner,
  releaseRecoveryArgocdRefusalFlag,
  type Component,
  type Repository,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";

export interface ReleaseTarget extends Partial<Pick<Component, "owner">> {
  name: string;
  namespace: string;
  timeout: string;
}

export type Recovery = "none" | "uninstalled" | "rolled-back";

interface Revision {
  revision?: number;
  status?: string;
}

const neverDeployed = new Set(["uninstalling", "pending-install", "failed"]);
const canceledChange = new Set(["pending-upgrade", "pending-rollback"]);

function scope(repository: Repository, target: ReleaseTarget): string[] {
  return [
    "--namespace",
    target.namespace,
    "--kube-context",
    repository.environment.kubeContext,
  ];
}

async function history(
  repository: Repository,
  runner: Runner,
  target: ReleaseTarget,
): Promise<Revision[] | undefined> {
  try {
    const { stdout } = await runner.run(
      "helm",
      [
        "history",
        target.name,
        ...scope(repository, target),
        "--output",
        "json",
      ],
      { capture: true },
    );
    return JSON.parse(stdout) as Revision[];
  } catch (error) {
    if (
      error instanceof CommandError &&
      /release: not found/.test(error.result.stderr)
    ) {
      return undefined;
    }
    throw error;
  }
}

function lastRevisionWith(
  revisions: Revision[],
  status: string,
): number | undefined {
  return revisions.findLast((entry) => entry.status === status)?.revision;
}

export async function recoverRelease(
  repository: Repository,
  runner: Runner,
  target: ReleaseTarget,
  beforeUninstall?: () => Promise<void>,
  deliveryInstalled = false,
): Promise<Recovery> {
  const revisions = await history(repository, runner, target);
  if (!revisions?.length) {
    return "none";
  }
  const latest = revisions.at(-1)?.status ?? "";
  const common = [...scope(repository, target), "--wait", "--timeout"];
  if (revisions.every(({ status }) => neverDeployed.has(status ?? ""))) {
    await beforeUninstall?.();
    await runner.run(
      "helm",
      ["uninstall", target.name, ...common, target.timeout],
      { capture: false },
    );
    if (await history(repository, runner, target)) {
      throw new Error(
        `release ${target.name} in namespace ${target.namespace} is still present after uninstall; check it with helm history ${target.name} --namespace ${target.namespace} and rerun`,
      );
    }
    return "uninstalled";
  }
  if (canceledChange.has(latest)) {
    const live =
      lastRevisionWith(revisions, "deployed") ??
      lastRevisionWith(revisions, "superseded");
    if (live === undefined) {
      return "none";
    }
    if (
      deliveryInstalled &&
      featureEnabled(
        repository.environment,
        releaseRecoveryArgocdRefusalFlag,
      ) &&
      releaseOwner(repository.environment, target) === "argocd"
    ) {
      throw new Error(
        `release ${target.name} in namespace ${target.namespace} is owned by Argo CD, so kore refuses helm rollback to revision ${live}; roll it back with a git revert of its record in infra/catalog/components.yaml, or turn platform-argocd-delivery off in ${repository.environment.name} to hand it back to Helm (ADR 0153)`,
      );
    }
    await runner.run(
      "helm",
      ["rollback", target.name, String(live), ...common, target.timeout],
      { capture: false },
    );
    const after = await history(repository, runner, target);
    if (after?.at(-1)?.status !== "deployed") {
      throw new Error(
        `release ${target.name} in namespace ${target.namespace} is not deployed after rolling back to revision ${live}; check helm history and rerun`,
      );
    }
    return "rolled-back";
  }
  return "none";
}
