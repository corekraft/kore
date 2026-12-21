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

export async function hostLayerProblems(
  repository: Repository,
  runner: Runner,
  onHost: boolean,
): Promise<MissingPrerequisite[]> {
  if (!onHost) {
    if (featureEnabled(repository.environment, REMOTE_REFUSAL_FLAG)) {
      return hostRemoteProblems();
    }
    return hostProblems(repository, runner);
  }
  return [
    ...(await onHostClusterProblems(repository, runner)),
    ...(await hostAppliedProblems(repository, runner)),
  ];
}
