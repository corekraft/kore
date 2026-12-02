import { externalGateway, gatewayArgs, internalGateway } from "./gateways.js";
import {
  databaseRoutesFlag,
  featureEnabled,
  otlpRouteFlag,
  platformHostnameOwnershipFlag,
  platformSharedGatewayFlag,
} from "./features.js";
import { dnsHelmArgs } from "./dns-helm-args.js";
import {
  clusterResolutionArgs,
  suborgNetworkArgs,
} from "./platform-cluster-resolution.js";
import { keycloakWaitArgs } from "./platform-keycloak-wait.js";
import { platformDomainVariable, runTimeDomain } from "./run-time-domain.js";
import { postgresqlFlagArgs } from "./postgresql-flag-args.js";
import type { Environment } from "./types.js";

export interface PlatformPlan {
  domain: string;
  organizationId: string;
}

type DeclaredPlatform = Partial<PlatformPlan> & { deprecatedAlias?: unknown };

export const gatewayEntryPort = 443;

export const maxDomainLength = 180;

const label = "[a-z0-9](?:[-a-z0-9]{0,61}[a-z0-9])?";
const domainPattern = new RegExp(`^(?:${label}\\.)+${label}$`);
const labelPattern = new RegExp(`^${label}$`);

const missing = (environment: Environment) =>
  `environment ${environment.name} must declare platform.domain and platform.organizationId (for example kore.internal and platform)`;

function declared(environment: Environment): DeclaredPlatform | undefined {
  return environment.platform;
}

export function platformPlan(
  environment: Environment,
  env: NodeJS.ProcessEnv = process.env,
): PlatformPlan {
  const field = declared(environment);
  if (field?.domain === undefined || field.organizationId === undefined) {
    throw new Error(missing(environment));
  }
  return {
    domain: runTimeDomain(environment, env) ?? field.domain,
    organizationId: field.organizationId,
  };
}

export function runTimeDomainErrors(
  environment: Environment,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const value = runTimeDomain(environment, env);
  if (
    value === undefined ||
    (domainPattern.test(value) && value.length <= maxDomainLength)
  ) {
    return [];
  }
  return [
    `${platformDomainVariable} must be a lowercase DNS name of at least two labels, at most ${maxDomainLength} characters, for example example.com; fix ${platformDomainVariable} in the shell that runs kore`,
  ];
}

function removedAliasError(environment: Environment): string {
  return `platform.deprecatedAlias was removed with the kore.local listener (ADR 0176); delete the field from environment ${environment.name}`;
}

export function platformDomainErrors(
  environment: Environment,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const field = declared(environment);
  if (field === undefined) {
    return [missing(environment)];
  }
  const { domain, organizationId } = field;
  const where = `in environment ${environment.name}`;
  const domainValid = typeof domain === "string" && domainPattern.test(domain);
  return [
    ...(domainValid
      ? []
      : [
          `platform.domain must be a lowercase DNS name of at least two labels, for example kore.internal, ${where}, got ${JSON.stringify(domain)}`,
        ]),
    ...(domainValid && domain.length > maxDomainLength
      ? [
          `platform.domain must be at most ${maxDomainLength} characters so <service>.<organizationId>.<domain> fits 253, ${where}, got ${domain.length}`,
        ]
      : []),
    ...(field.deprecatedAlias === undefined
      ? []
      : [removedAliasError(environment)]),
    ...(typeof organizationId === "string" && labelPattern.test(organizationId)
      ? []
      : [
          `platform.organizationId must be one lowercase DNS label, for example platform, ${where}, got ${JSON.stringify(organizationId)}`,
        ]),
    ...runTimeDomainErrors(environment, env),
  ];
}

export function platformWildcard(
  environment: Environment,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const { domain, organizationId } = platformPlan(environment, env);
  return `*.${organizationId}.${domain}`;
}

export function otlpHostname(
  environment: Environment,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const { domain, organizationId } = platformPlan(environment, env);
  return `otlp.${organizationId}.${domain}`;
}

export function otlpByName(environment: Environment): boolean {
  return featureEnabled(environment, otlpRouteFlag);
}

function otlpRouteArgs(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv,
): string[] {
  if (component !== "kore-otlp-route" || !otlpByName(environment)) {
    return [];
  }
  return [
    "--set-string",
    `otlpRoute.hostname=${otlpHostname(environment, env)}`,
    "--set-string",
    `otlpRoute.gateway.name=${internalGateway(environment).name}`,
    "--set-string",
    `otlpRoute.gateway.namespace=${internalGateway(environment).namespace}`,
  ];
}

const domainValueKeys: Record<string, string | undefined> = {
  "kore-platform-apis": "platformDomain",
  "kore-platform-config": "gateway.hostname",
  "kore-local-tls": "gateway.hostname",
  "kore-platform-dns": "zone",
};

const wildcardValueKeys: Record<string, string | undefined> = {
  "kore-platform-config": "gateway.platformHostname",
};

const sharedGatewayValueKeys: Record<string, string | undefined> = {
  "kore-platform-backstage": "sharedGateway",
  "kore-platform-keycloak": "sharedGateway",
  "kore-golden-path-delivery": "ingress.sharedGateway",
};

export function keycloakHostname(
  environment: Environment,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const { domain, organizationId } = platformPlan(environment, env);
  return featureEnabled(environment, platformSharedGatewayFlag)
    ? `keycloak.${organizationId}.${domain}`
    : `keycloak.${domain}`;
}

export function backstageHostname(
  environment: Environment,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const { domain, organizationId } = platformPlan(environment, env);
  return featureEnabled(environment, platformSharedGatewayFlag)
    ? `backstage.${organizationId}.${domain}`
    : `backstage.${domain}`;
}

function backstageHostArgs(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv,
): string[] {
  return component === "kore-platform-backstage"
    ? [
        "--set-string",
        `backstageHostname=${backstageHostname(environment, env)}`,
      ]
    : [];
}

const keycloakHostComponents = [
  "kore-platform-keycloak",
  "kore-platform-backstage",
];

function keycloakHostArgs(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv,
): string[] {
  return keycloakHostComponents.includes(component)
    ? ["--set-string", `keycloakHostname=${keycloakHostname(environment, env)}`]
    : [];
}

function sharedGatewayArgs(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv,
): string[] {
  const key = sharedGatewayValueKeys[component];
  if (
    key === undefined ||
    !featureEnabled(environment, platformSharedGatewayFlag)
  ) {
    return [];
  }
  const { domain, organizationId } = platformPlan(environment, env);
  return [
    ["name", internalGateway(environment).name],
    ["namespace", internalGateway(environment).namespace],
    ...(component === "kore-platform-backstage"
      ? []
      : [["domain", `${organizationId}.${domain}`]]),
  ].flatMap(([field, value]) => ["--set-string", `${key}.${field}=${value}`]);
}

function databaseRoutesArgs(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv,
): string[] {
  if (!featureEnabled(environment, databaseRoutesFlag)) {
    return [];
  }
  if (component === "kore-postgresql-rbac") {
    return ["--set", "databaseRoutes=true"];
  }
  if (component === "kore-postgresql-api") {
    const { domain, organizationId } = platformPlan(environment, env);
    return [
      "--set",
      "databaseRoutes=true",
      "--set-string",
      `platformDomain=${domain}`,
      "--set-string",
      `organizationId=${organizationId}`,
      "--set-string",
      `gateway.name=${internalGateway(environment).name}`,
      "--set-string",
      `gateway.namespace=${internalGateway(environment).namespace}`,
    ];
  }
  return [];
}

export { localCaConfigMap } from "./platform-cluster-resolution.js";

export function internalDomainOf(
  environment: Environment,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const { domain } = platformPlan(environment, env);
  return externalGateway(environment) === undefined
    ? domain
    : `internal.${domain}`;
}

function zoneArgs(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv,
): string[] {
  if (
    component !== "kore-platform-apis" ||
    !featureEnabled(environment, platformHostnameOwnershipFlag)
  ) {
    return [];
  }
  return [
    "--set-string",
    `platformOrganizationId=${platformPlan(environment, env).organizationId}`,
    "--set-string",
    `platformInternalDomain=${internalDomainOf(environment, env)}`,
  ];
}

export function platformHelmArgs(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv = process.env,
  suborgs: readonly string[] = [],
  foreignNames: readonly string[] = [],
): string[] {
  const key = domainValueKeys[component];
  const wildcard = wildcardValueKeys[component];
  const shared = [
    ...backstageHostArgs(environment, component, env),
    ...keycloakHostArgs(environment, component, env),
    ...keycloakWaitArgs(environment, component),
    ...zoneArgs(environment, component, env),
    ...sharedGatewayArgs(environment, component, env),
    ...gatewayArgs(environment, component),
    ...clusterResolutionArgs(environment, component),
    ...databaseRoutesArgs(environment, component, env),
    ...postgresqlFlagArgs(environment, component),
    ...suborgNetworkArgs(environment, component),
    ...otlpRouteArgs(environment, component, env),
    ...dnsHelmArgs(environment, component, env, suborgs, foreignNames),
  ];
  if (key === undefined && wildcard === undefined) {
    return shared;
  }
  const { domain } = platformPlan(environment, env);
  return [
    ...(key === undefined ? [] : ["--set-string", `${key}=${domain}`]),
    ...(wildcard === undefined
      ? []
      : ["--set-string", `${wildcard}=${platformWildcard(environment, env)}`]),
    ...shared,
  ];
}
