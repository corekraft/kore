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

export function acmeDns01HelmArgs(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv,
  suborgs: readonly string[] = [],
  foreignNames: readonly string[] = [],
): string[] {
  if (!featureEnabled(environment, acmeDns01Flag)) {
    return [];
  }
  if (component === certManagerComponent) {
    return ["--set-json", `extraArgs=${JSON.stringify(acmeResolverArgs)}`];
  }
  if (component !== platformCertificateComponent) {
    return [];
  }
  const errors = acmeDns01Errors(environment, env);
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  const domain =
    runTimeDomain(environment, env) ?? environment.platform?.domain;
  return [
    "--set-string",
    `acmeDns01.zone=${domain ?? ""}`,
    ...(suborgs.length > 0
      ? ["--set-json", `acmeDns01.suborgs=${JSON.stringify(suborgs)}`]
      : []),
    ...(foreignNames.length > 0
      ? ["--set-json", `acmeDns01.foreignNames=${JSON.stringify(foreignNames)}`]
      : []),
  ];
}
