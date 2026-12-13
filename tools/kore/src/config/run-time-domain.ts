import { placeholderPlatformDomain } from "./service-names.js";
import type { Environment } from "./types.js";

export const platformDomainVariable = "KORE_PLATFORM_DOMAIN";

export function runTimeDomain(
  environment: Environment,
  env: NodeJS.ProcessEnv,
): string | undefined {
  const value = env[platformDomainVariable];
  return environment.provider === "managed" && value ? value : undefined;
}

export function overlayDeclaresRealDomain(environment: Environment): boolean {
  const domain = environment.platform?.domain;
  return (
    domain !== undefined &&
    domain !== "" &&
    domain !== placeholderPlatformDomain
  );
}

export function platformDomainOrigin(
  environment: Environment,
  env: NodeJS.ProcessEnv = process.env,
): "overlay" | "run-time" {
  return runTimeDomain(environment, env) === undefined ? "overlay" : "run-time";
}
