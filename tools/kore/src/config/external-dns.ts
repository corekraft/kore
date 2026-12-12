import { externalDnsFlag, featureEnabled } from "./features.js";
import { isLocalProvider } from "./provider.js";
import { runTimeDomain, platformDomainVariable } from "./run-time-domain.js";
import { runTimeValue, runTimeVariables } from "./run-time.js";
import type { Environment } from "./types.js";

export const externalDnsComponent = "external-dns";

export const secretVersionAnnotation = "platform.kore.dev/secret-version";

const localTarget = "127.0.0.1";

function domainInForce(
  environment: Environment,
  env: NodeJS.ProcessEnv,
): string {
  return runTimeDomain(environment, env) ?? environment.platform?.domain ?? "";
}

export function externalDnsErrors(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv,
): string[] {
  if (
    component !== externalDnsComponent ||
    !featureEnabled(environment, externalDnsFlag)
  ) {
    return [];
  }
  const prefix = `environment ${environment.name} turns on ${externalDnsFlag}, which needs`;
  const suffix = `, or turn ${externalDnsFlag} off`;
  const placeholder =
    environment.provider === "managed" &&
    runTimeDomain(environment, env) === undefined
      ? [
          `${prefix} the platform domain: the overlay holds the placeholder ${environment.platform?.domain ?? ""}; set ${platformDomainVariable} in the shell that runs kore to the platform domain${suffix}`,
        ]
      : [];
  if (isLocalProvider(environment)) {
    return placeholder;
  }
  const address = runTimeValue(runTimeVariables.publicIPv4, env, {});
  const zone = runTimeValue(runTimeVariables.cloudflareZoneId, env, {});
  return [
    ...placeholder,
    ...(address === undefined
      ? [
          `${prefix} the run-time value ${runTimeVariables.publicIPv4} (the host's public IPv4 address); set it in the shell that runs kore${suffix}`,
        ]
      : []),
    ...(zone === undefined
      ? [
          `${prefix} the run-time value ${runTimeVariables.cloudflareZoneId} (the Cloudflare zone id of the platform domain); set it in the shell that runs kore${suffix}`,
        ]
      : []),
  ];
}

export function externalDnsHelmArgs(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv,
): string[] {
  if (
    component !== externalDnsComponent ||
    !featureEnabled(environment, externalDnsFlag)
  ) {
    return [];
  }
  const errors = externalDnsErrors(environment, component, env);
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  const domain = domainInForce(environment, env);
  const local = isLocalProvider(environment);
  const target = local
    ? localTarget
    : runTimeValue(runTimeVariables.publicIPv4, env, {});
  const zone = local
    ? undefined
    : runTimeValue(runTimeVariables.cloudflareZoneId, env, {});
  return [
    "--set-string",
    `domainFilters[0]=${domain}`,
    "--set-string",
    `excludeDomains[0]=internal.${domain}`,
    "--set-string",
    `extraArgs.default-targets=${target ?? ""}`,
    ...(local ? [] : ["--set", "extraArgs.force-default-targets=true"]),
    ...(zone === undefined
      ? []
      : ["--set-string", `extraArgs.zone-id-filter=${zone}`]),
  ];
}

export function externalDnsSecretVersionArgs(
  component: string,
  secretVersion: string,
): string[] {
  if (component !== externalDnsComponent) {
    return [];
  }
  const key = secretVersionAnnotation.replaceAll(".", "\\.");
  return ["--set-string", `podAnnotations.${key}=${secretVersion}`];
}
