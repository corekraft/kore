import { endpointShape, offHostEndpointErrors } from "./backup-target.js";
import { runTimeNeededBy, runTimeValue, runTimeVariables } from "./run-time.js";
import type { BackupTargetDeclaration, Environment } from "./types.js";

const endpointName = runTimeVariables.backupEndpoint;
const endpointRegex = new RegExp(endpointShape);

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

function missingErrors(environment: Environment, flags: string[]): string[] {
  const turnedOn = flags.join(" and ");
  return [
    `environment ${environment.name} turns on ${turnedOn}, which needs the run-time value ${endpointName} (the off-host backup endpoint, which the overlay holds only as a placeholder); set ${endpointName} in the shell that runs kore to the endpoint's origin, or turn ${turnedOn} off`,
  ];
}

function valueErrors(environment: Environment, value: string): string[] {
  if (!endpointRegex.test(value)) {
    return [
      `${endpointName} must be an https origin with a lowercase host and an optional port, for example https://s3.example.com; fix ${endpointName} in the shell that runs kore`,
    ];
  }
  if (environment.backup?.target.kind !== "off-host") {
    return [];
  }
  return offHostEndpointErrors(value, environment.platform?.domain).map(
    (message) => `${endpointName} is refused: ${message}`,
  );
}

export function backupEndpointErrors(
  environment: Environment,
  env: NodeJS.ProcessEnv,
): string[] {
  const flags = runTimeNeededBy(environment)
    .filter(({ name }) => name === endpointName)
    .map(({ flag }) => flag);
  if (flags.length === 0) {
    return [];
  }
  const value = runTimeValue(endpointName, env, {});
  return value === undefined
    ? missingErrors(environment, flags)
    : valueErrors(environment, value);
}
