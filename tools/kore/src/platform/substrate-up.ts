import {
  featureEnabled,
  type Environment,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { plannedGoldenBuild } from "./substrate-render.js";
import { recoverRelease } from "./release-recovery.js";
import {
  applyFor,
  configuredSettingsFor,
  filesFor,
  substrateReleaseTargets,
  type SubstrateUpOptions,
} from "./substrate-up-config.js";
import { goldenPorts, sharedPorts } from "./substrate-up-ports.js";
import {
  closeKilledWindow,
  closeWithSandboxApiOff,
  startSubstrate,
  substrateStartApplies,
  type ClosePorts,
} from "./substrate-start.js";
import { releaseInstalled } from "./substrate-settings.js";

export const agentSubstrateFlag = "agent-substrate";
export const agentRuntimeServiceFlag = "agent-runtime-service";
export const localSubstrateOpeningFlag = "local-substrate-opening";

export function substrateUpOn(
  environment: Pick<Environment, "features">,
): boolean {
  return (
    featureEnabled(environment, agentSubstrateFlag) &&
    featureEnabled(environment, agentRuntimeServiceFlag)
  );
}

function substrateOpeningOn(
  environment: Pick<Environment, "features">,
): boolean {
  return (
    substrateUpOn(environment) &&
    featureEnabled(environment, localSubstrateOpeningFlag)
  );
}

export async function startAgentSubstrateOnUp(
  repository: Repository,
  runner: Runner,
  options: SubstrateUpOptions = {},
): Promise<void> {
  const { environment } = repository;
  if (!substrateOpeningOn(environment) || !substrateStartApplies(environment)) {
    return;
  }
  const files = filesFor(options);
  const reads = { runner, kubeContext: environment.kubeContext };
  const configured = configuredSettingsFor(repository, files);
  const apply = applyFor(repository, reads, files, configured);
  let plan;
  try {
    plan = await plannedGoldenBuild(repository, reads);
  } catch (error) {
    throw await closeAfterPlanError(
      sharedPorts(apply),
      error,
      `helm get values kore-agent-runtime --namespace ${apply.serviceNamespace} --kube-context ${apply.reads.kubeContext} --all`,
    );
  }
  await startSubstrate({
    environment,
    needed: plan.needed,
    configuredSettings: configured,
    clock: options.clock,
    ports: {
      ...sharedPorts(apply),
      ...goldenPorts(apply, plan.rendered, options.clock),
    },
  });
}

export async function closeKilledWindowOnUp(
  repository: Repository,
  runner: Runner,
  options: SubstrateUpOptions = {},
): Promise<void> {
  const { environment } = repository;
  if (!substrateUpOn(environment) || !substrateStartApplies(environment)) {
    return;
  }
  const files = filesFor(options);
  const reads = { runner, kubeContext: environment.kubeContext };
  const targets = substrateReleaseTargets(repository);
  for (const target of targets) {
    await recoverRelease(repository, runner, target);
  }
  for (const target of targets) {
    if (!(await releaseInstalled(reads, target.name, target.namespace))) {
      return;
    }
  }
  const configured = configuredSettingsFor(repository, files);
  await closeKilledWindow(
    environment,
    sharedPorts(applyFor(repository, reads, files, configured)),
    options.clock,
  );
}

async function closeAfterPlanError(
  ports: ClosePorts,
  planError: unknown,
  valuesCommand: string,
): Promise<unknown> {
  try {
    await closeWithSandboxApiOff(ports);
    return planError;
  } catch (closeError) {
    return new Error(
      `${errorText(planError)} The close of Agent Substrate also failed: ${errorText(closeError)}. The start cannot prove the sandbox API is off, so read its value with ${valuesCommand}, then run kore platform up --environment local again.`,
    );
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
