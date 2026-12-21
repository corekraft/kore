import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { hostAddressProblems } from "./preflight-host-addresses.js";
import {
  hostLayerProblems,
  remoteRefusalProblems,
} from "./preflight-host-layer.js";
import { kubeProblems } from "./preflight-kube.js";
import { lockProblems } from "./preflight-locks.js";
import {
  renderMissing,
  type MissingPrerequisite,
} from "./preflight-message.js";
import { sopsProblems } from "./preflight-sops.js";

const preflightedEnvironment = "vps";
const onHostFlag = "platform-rollout-apply";

export interface PreflightLocks {
  chartLock: string | undefined;
  templateLock: string | undefined;
}

export interface PreflightOptions {
  onHost?: boolean;
}

export async function platformPreflight(
  repository: Repository,
  runner: Runner,
  locks: PreflightLocks,
  options: PreflightOptions = {},
): Promise<void> {
  const name = repository.environment.name;
  const onHost = options.onHost === true;
  if (onHost && !featureEnabled(repository.environment, onHostFlag)) {
    throw new Error(
      `--on-host needs the flag \`${onHostFlag}\`, which is off in the \`${name}\` environment. Run \`harness flag progress --environment ${name}\` to see the flags, or run without --on-host.`,
    );
  }
  if (name !== preflightedEnvironment) {
    return;
  }
  const missing: MissingPrerequisite[] = [
    ...sopsProblems(repository),
    ...(await lockProblems(locks)),
  ];
  const refusal = remoteRefusalProblems(repository, onHost);
  if (refusal !== undefined) {
    missing.push(...refusal);
  } else {
    missing.push(
      ...(await kubeProblems(repository, runner)),
      ...(await hostLayerProblems(repository, runner, onHost)),
      ...(await hostAddressProblems(repository, runner)),
    );
  }
  if (missing.length > 0) {
    throw new Error(renderMissing(name, missing));
  }
}
