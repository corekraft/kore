import { localAppSubjects, localEnvironment } from "./app-signers.js";
import { isLocalProvider } from "./provider.js";
import type { Repository } from "./types.js";

export const localAppAdmissionFlag = "local-app-admission";
const koreLocalCluster = "kore-local";
const agentRuntimeServiceFlag = "agent-runtime-service";
const agentRuntimeImages = "ghcr.io/corekraft/agent-runtime/**";

const isOn = (environment: Repository["environment"], flag: string): boolean =>
  environment.features?.[flag] === true;

function isKoreLocal(repository: Repository): boolean {
  const { environment } = repository;
  return (
    environment.name === localEnvironment &&
    isLocalProvider(environment) &&
    environment.k3d?.clusterName === koreLocalCluster
  );
}

export function localAppAdmissionErrors(repository: Repository): string[] {
  const { environment } = repository;
  if (!isOn(environment, localAppAdmissionFlag)) {
    return [];
  }
  if (!isKoreLocal(repository)) {
    return [
      `environment ${environment.name} turns on ${localAppAdmissionFlag}, which only the kore-local cluster reads (environment local, k3d cluster kore-local); turn ${localAppAdmissionFlag} off in the ${environment.name} environment overlay`,
    ];
  }
  return [
    ...(isOn(environment, agentRuntimeServiceFlag)
      ? [
          `${localAppAdmissionFlag} and ${agentRuntimeServiceFlag} both admit ${agentRuntimeImages}; turn one of them off in the local environment overlay`,
        ]
      : []),
    ...(localAppSubjects(repository).length === 0
      ? [
          `${localAppAdmissionFlag} needs appSigners.trust.subjects in the local image-policy values, naming the app images workflow at its exact commit; add the subject, or turn ${localAppAdmissionFlag} off`,
        ]
      : []),
  ];
}
