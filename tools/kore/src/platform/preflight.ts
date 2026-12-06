import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { hostAddressProblems } from "./preflight-host-addresses.js";
import { hostProblems } from "./preflight-host.js";
import { kubeProblems } from "./preflight-kube.js";
import { lockProblems } from "./preflight-locks.js";
import {
  renderMissing,
  type MissingPrerequisite,
} from "./preflight-message.js";
import { sopsProblems } from "./preflight-sops.js";

const preflightedEnvironment = "vps";

export interface PreflightLocks {
  chartLock: string | undefined;
  templateLock: string | undefined;
}

export async function platformPreflight(
  repository: Repository,
  runner: Runner,
  locks: PreflightLocks,
): Promise<void> {
  const name = repository.environment.name;
  if (name !== preflightedEnvironment) {
    return;
  }
  const missing: MissingPrerequisite[] = [
    ...sopsProblems(repository),
    ...(await lockProblems(locks)),
    ...(await kubeProblems(repository, runner)),
    ...(await hostProblems(repository, runner)),
    ...(await hostAddressProblems(repository, runner)),
  ];
  if (missing.length > 0) {
    throw new Error(renderMissing(name, missing));
  }
}
