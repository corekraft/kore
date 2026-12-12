import { acmeDns01Flag, featureEnabled } from "./features.js";
import { platformDomainVariable, runTimeDomain } from "./run-time-domain.js";
import { placeholderPlatformDomain } from "./service-names.js";
import type { Environment } from "./types.js";

export const certManagerComponent = "cert-manager";

export const platformCertificateComponent = "kore-local-tls";

const pinnedResolvers = ["1.1.1.1:53", "8.8.8.8:53"];

export const acmeResolverArgs: readonly string[] = [
  `--dns01-recursive-nameservers=${pinnedResolvers.join(",")}`,
  "--dns01-recursive-nameservers-only",
];

function overlayDeclaresRealDomain(environment: Environment): boolean {
  const domain = environment.platform?.domain;
  return (
    domain !== undefined &&
    domain !== "" &&
    domain !== placeholderPlatformDomain
  );
}

function overlayDomainProblem(environment: Environment): string {
  const domain = environment.platform?.domain;
  return domain === undefined || domain === ""
    ? "the overlay declares no platform domain"
    : `the overlay holds the placeholder ${domain}`;
}

export function acmeDns01Errors(
  environment: Environment,
  env: NodeJS.ProcessEnv,
): string[] {
  if (
    !featureEnabled(environment, acmeDns01Flag) ||
    environment.provider !== "managed" ||
    runTimeDomain(environment, env) !== undefined ||
    overlayDeclaresRealDomain(environment)
  ) {
    return [];
  }
  return [
    `environment ${environment.name} turns on ${acmeDns01Flag}, which needs the platform domain: ${overlayDomainProblem(environment)}; set ${platformDomainVariable} in the shell that runs kore to the platform domain, or turn ${acmeDns01Flag} off`,
  ];
}

export const platformOrganization = "platform";

const cloudflareZoneLabels = 2;

const solverZoneEnvironments: readonly string[] = ["nonprod", "prod"];

export function cloudflareZone(domain: string): string {
  return domain.split(".").slice(-cloudflareZoneLabels).join(".");
}

function solverZoneFor(environment: Environment, domain: string): string {
  return solverZoneEnvironments.includes(environment.name)
    ? cloudflareZone(domain)
    : domain;
}

export interface AcmeDns01Values {
  zone: string;
  solverZone: string;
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
    runTimeDomain(environment, env) ?? environment.platform?.domain ?? "";
  if (domain !== "" && domain.split(".").length < cloudflareZoneLabels) {
    throw new Error(
      `environment ${environment.name} turns on ${acmeDns01Flag} with the platform domain ${domain}, which has one label; ${acmeDns01Flag} needs at least two labels, such as example.com. Set ${platformDomainVariable} in the shell that runs kore to the platform domain with two labels or more, or turn ${acmeDns01Flag} off`,
    );
  }
  return {
    zone: domain,
    solverZone: solverZoneFor(environment, domain),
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
    "--set-string",
    `acmeDns01.solverZone=${values.solverZone}`,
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
