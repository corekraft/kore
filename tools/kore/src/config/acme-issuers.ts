import { appliedFlags } from "./flag-manifest.js";
import { committedEnvironment } from "./provider.js";
import {
  acmeIssuersFlag,
  externalGatewayFlag,
  featureEnabled,
} from "./features.js";
import { platformDomainVariable, runTimeDomain } from "./run-time-domain.js";
import type { Environment, FlagManifest } from "./types.js";

const stagingIssuer = "letsencrypt-staging";

export function acmeCertificateIssuer(): string {
  return stagingIssuer;
}

export function externalGatewayAcmeIssuersErrors(
  environment: Environment,
  flags: FlagManifest,
): string[] {
  if (
    !featureEnabled(environment, externalGatewayFlag) ||
    !appliedFlags(flags, committedEnvironment(environment)).includes(
      acmeIssuersFlag,
    ) ||
    featureEnabled(environment, acmeIssuersFlag)
  ) {
    return [];
  }
  return [
    `environment ${environment.name} turns on ${externalGatewayFlag}, which needs ${acmeIssuersFlag}, but ${acmeIssuersFlag} is off there; set "${acmeIssuersFlag}": true in the ${environment.name} overlay, or turn ${externalGatewayFlag} off (ADR 0157)`,
  ];
}

export function acmeIssuersErrors(
  environment: Environment,
  env: NodeJS.ProcessEnv,
): string[] {
  if (
    !featureEnabled(environment, acmeIssuersFlag) ||
    environment.provider !== "managed" ||
    runTimeDomain(environment, env) !== undefined
  ) {
    return [];
  }
  return [
    `environment ${environment.name} turns on ${acmeIssuersFlag}, which needs the platform domain: the overlay holds the placeholder ${environment.platform?.domain ?? ""}; set ${platformDomainVariable} in the shell that runs kore to the platform domain, or turn ${acmeIssuersFlag} off`,
  ];
}
