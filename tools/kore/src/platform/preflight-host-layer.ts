import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { hostAppliedProblems } from "./preflight-host-applied.js";
import { hostProblems } from "./preflight-host.js";
import {
  REMOTE_REFUSAL_FLAG,
  hostRemoteProblems,
} from "./preflight-host-remote.js";
import type { MissingPrerequisite } from "./preflight-message.js";
import { onHostClusterProblems } from "./preflight-on-host-cluster.js";

export function remoteRefusalProblems(
  repository: Repository,
  onHost: boolean,
): MissingPrerequisite[] | undefined {
  if (onHost || !featureEnabled(repository.environment, REMOTE_REFUSAL_FLAG)) {
    return undefined;
  }
  return hostRemoteProblems();
}

export async function hostLayerProblems(
  repository: Repository,
  runner: Runner,
  onHost: boolean,
): Promise<MissingPrerequisite[]> {
  if (!onHost) {
    const refusal = remoteRefusalProblems(repository, onHost);
    if (refusal !== undefined) {
      return refusal;
    }
    return hostProblems(repository, runner);
  }
  return [
    ...(await onHostClusterProblems(repository, runner)),
    ...(await hostAppliedProblems(repository, runner)),
  ];
}
