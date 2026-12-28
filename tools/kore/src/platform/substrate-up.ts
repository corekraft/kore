import {
  featureEnabled,
  type Environment,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { plannedGoldenBuild } from "./substrate-render.js";
import {
  applyFor,
  configuredSettingsFor,
  filesFor,
  type SubstrateUpOptions,
} from "./substrate-up-config.js";
import {
  goldenPorts,
  noGoldenPorts,
  sharedPorts,
} from "./substrate-up-ports.js";
import { startSubstrate, substrateStartApplies } from "./substrate-start.js";

export const agentSubstrateFlag = "agent-substrate";
export const agentRuntimeServiceFlag = "agent-runtime-service";

export function substrateUpOn(
  environment: Pick<Environment, "features">,
): boolean {
  return (
    featureEnabled(environment, agentSubstrateFlag) &&
    featureEnabled(environment, agentRuntimeServiceFlag)
  );
}

export async function startAgentSubstrateOnUp(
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
  const apply = applyFor(repository, reads, files);
  const configured = configuredSettingsFor(repository, files);
  let plan;
  try {
    plan = await plannedGoldenBuild(repository, reads);
  } catch (error) {
    await startSubstrate({
      environment,
      needed: false,
      configuredSettings: configured,
      ports: { ...sharedPorts(apply), ...noGoldenPorts() },
    });
    throw error;
  }
  await startSubstrate({
    environment,
    needed: plan.needed,
    configuredSettings: configured,
    ports: {
      ...sharedPorts(apply),
      ...goldenPorts(apply, plan.rendered, options.clock),
    },
  });
}
