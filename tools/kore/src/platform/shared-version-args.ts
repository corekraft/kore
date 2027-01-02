import { readSharedVersion } from "./shared-version.js";

export function sharedVersionArgs(
  environmentName: string,
  environment: Readonly<Record<string, unknown>>,
): string[] {
  const version = readSharedVersion(environmentName, environment);
  return version === undefined
    ? []
    : ["--set-string", `sharedVersion=${version}`];
}
