import { assertExpectedCluster } from "./cluster.js";
import type { Repository } from "../config/index.js";
import {
  featureEnabled,
  managedEmptyTargetCheckFlag,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";

function emptyTargetRefusal(repository: Repository, cause: unknown): string {
  const { name, kubeContext } = repository.environment;
  const reason = cause instanceof Error ? cause.message : String(cause);
  return [
    `${kubeContext} does not answer, so it is either empty or unreachable.`,
    "If it is empty: Ansible owns its VMs and their k3s, and kore never installs them.",
    "Run `ansible-playbook --diff epyc.yaml` in infra/hosts/vps, then rerun",
    `\`kore platform up --environment ${name}\`.`,
    "If it is unreachable: check the kube context and the tailnet.",
    `The read said: ${reason}`,
  ].join(" ");
}

export async function assertManagedCluster(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  if (!featureEnabled(repository.environment, managedEmptyTargetCheckFlag)) {
    await assertExpectedCluster(repository, runner);
    return;
  }
  try {
    await assertExpectedCluster(repository, runner);
  } catch (error) {
    throw new Error(emptyTargetRefusal(repository, error), { cause: error });
  }
}
