import { acmeDns01Flag, featureEnabled } from "./features.js";
import { platformDomainVariable, runTimeDomain } from "./run-time-domain.js";
import type { Environment } from "./types.js";

export const certManagerComponent = "cert-manager";

export const platformCertificateComponent = "kore-local-tls";

const pinnedResolvers = ["1.1.1.1:53", "8.8.8.8:53"];

export const acmeResolverArgs: readonly string[] = [
  `--dns01-recursive-nameservers=${pinnedResolvers.join(",")}`,
  "--dns01-recursive-nameservers-only",
];

export function acmeDns01Errors(
  environment: Environment,
  env: NodeJS.ProcessEnv,
): string[] {
  if (
    !featureEnabled(environment, acmeDns01Flag) ||
    environment.provider !== "managed" ||
    runTimeDomain(environment, env) !== undefined
  ) {
    return [];
  }
  return [
    `environment ${environment.name} turns on ${acmeDns01Flag}, which needs the platform domain: the overlay holds the placeholder ${environment.platform?.domain ?? ""}; set ${platformDomainVariable} in the shell that runs kore to the platform domain, or turn ${acmeDns01Flag} off`,
  ];
}

export const platformOrganization = "platform";

export interface AcmeDns01Values {
  zone: string;
  suborgs: string[];
  foreignNames?: string[];
}

export function acmeDns01Values(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv,
  suborgs: readonly string[] = [],
  foreignNames: readonly string[] = [],
): AcmeDns01Values | undefined {
  if (
    component !== platformCertificateComponent ||
    !featureEnabled(environment, acmeDns01Flag)
  ) {
    return undefined;
  }
  const errors = acmeDns01Errors(environment, env);
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  const domain =
    runTimeDomain(environment, env) ?? environment.platform?.domain;
  return {
    zone: domain ?? "",
    suborgs: [...new Set([platformOrganization, ...suborgs])],
    ...(foreignNames.length > 0 ? { foreignNames: [...foreignNames] } : {}),
  };
}

export function acmeDns01HelmArgs(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv,
  suborgs: readonly string[] = [],
  foreignNames: readonly string[] = [],
): string[] {
  if (component === certManagerComponent) {
    return featureEnabled(environment, acmeDns01Flag)
      ? ["--set-json", `extraArgs=${JSON.stringify(acmeResolverArgs)}`]
      : [];
  }
  const values = acmeDns01Values(
    environment,
    component,
    env,
    suborgs,
    foreignNames,
  );
  if (values === undefined) {
    return [];
  }
  return [
    "--set-string",
    `acmeDns01.zone=${values.zone}`,
    "--set-json",
    `acmeDns01.suborgs=${JSON.stringify(values.suborgs)}`,
    ...(values.foreignNames === undefined
      ? []
      : [
          "--set-json",
          `acmeDns01.foreignNames=${JSON.stringify(values.foreignNames)}`,
        ]),
  ];
}
