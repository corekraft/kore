import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { hostRemoteProblems } from "./preflight-host-remote.js";
import type { MissingPrerequisite } from "./preflight-message.js";
import { onHostClusterProblems } from "./preflight-on-host-cluster.js";

export function remoteRefusalProblems(
  onHost: boolean,
): MissingPrerequisite[] | undefined {
  return onHost ? undefined : hostRemoteProblems();
}

export function hostLayerProblems(
  repository: Repository,
  runner: Runner,
): Promise<MissingPrerequisite[]> {
  return onHostClusterProblems(repository, runner);
}
