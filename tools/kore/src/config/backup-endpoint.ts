import { backupFlags, offHostErrors } from "./backup-target.js";
import { runTimeValue, runTimeVariables } from "./run-time.js";
import type { Environment } from "./types.js";

export const backupEndpointVariable = runTimeVariables.backupEndpoint;

export async function backupEndpointErrors(
  environment: Environment,
  env: NodeJS.ProcessEnv,
  loadValues: () => Promise<Readonly<Record<string, string>>>,
): Promise<string[]> {
  const declared = environment.backup;
  const flagsOn = backupFlags.filter(
    (name) => environment.features?.[name] === true,
  );
  if (
    declared === undefined ||
    declared.target.kind !== "off-host" ||
    flagsOn.length === 0
  ) {
    return [];
  }
  const endpoint = runTimeValue(
    backupEndpointVariable,
    env,
    await loadValues(),
  );
  if (endpoint === undefined) {
    return flagsOn.map(
      (name) =>
        `flag ${name} is on in the ${environment.name} overlay, which needs the run-time value ${backupEndpointVariable}, the endpoint of the off-host bucket; set it in the shell that runs kore or in ~/.kore/runtime.env, or turn ${name} off`,
    );
  }
  return offHostErrors(
    { ...declared, target: { ...declared.target, endpoint } },
    environment.platform?.domain,
  );
}
