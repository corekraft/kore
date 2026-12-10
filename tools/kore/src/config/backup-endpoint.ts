import { runTimeNeededBy, runTimeValue, runTimeVariables } from "./run-time.js";
import type { BackupTargetDeclaration, Environment } from "./types.js";

const endpointName = runTimeVariables.backupEndpoint;

export function backupEndpoint(
  declared: string,
  env: NodeJS.ProcessEnv,
): string {
  return runTimeValue(endpointName, env, {}) ?? declared;
}

export function backupTarget(
  declared: BackupTargetDeclaration,
  env: NodeJS.ProcessEnv,
): BackupTargetDeclaration {
  return { ...declared, endpoint: backupEndpoint(declared.endpoint, env) };
}

export function backupEndpointErrors(
  environment: Environment,
  env: NodeJS.ProcessEnv,
): string[] {
  const flags = runTimeNeededBy(environment)
    .filter(({ name }) => name === endpointName)
    .map(({ flag }) => flag);
  if (flags.length === 0 || runTimeValue(endpointName, env, {}) !== undefined) {
    return [];
  }
  const turnedOn = flags.join(" and ");
  return [
    `environment ${environment.name} turns on ${turnedOn}, which needs the run-time value ${endpointName} (the off-host backup endpoint, which the overlay holds only as a placeholder); set ${endpointName} in the shell that runs kore to the endpoint's origin, or turn ${turnedOn} off`,
  ];
}
