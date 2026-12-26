import {
  externalGatewayStaticListenerFlag,
  featureEnabled,
  platformSharedGatewayFlag,
  serviceListenerSetsFlag,
  suborgGatewayListenersFlag,
} from "./features.js";
import * as routeParent from "./gateways-route-external-parent.js";
import { externalGatewaySuborgRoutesErrors } from "./gateways-suborg-routes.js";
import type { Environment, GatewayEntry, GatewayRef } from "./types.js";

const dnsLabel = /^[a-z0-9](?:[-a-z0-9]{0,61}[a-z0-9])?$/;

type DeclaredEntry = Partial<GatewayEntry>;

type DeclaredPlatform = Partial<Environment["platform"]>;

const noGateway = (name: string) =>
  `environment ${name} must declare gateways.internal (or the single gateway field), for example kore-gateway in kore-system`;

const listenerSetsIssuer = (name: string) =>
  `service-listener-sets is on in environment ${name}, which needs an issuer on gateways.internal: each suborg's wildcard certificate comes from it; add gateways.internal with name, namespace, port and issuer, for example kore-gateway in kore-system on port 443 with issuer kore-local-ca, or turn service-listener-sets off`;

const missingInternal = (name: string) =>
  `gateways.internal is required when gateways is declared; add gateways.internal with name, namespace, port and issuer (for example kore-gateway in kore-system on port 443 with issuer kore-local-ca) in environment ${name}`;

export function internalGateway(environment: Environment): GatewayRef {
  const entry = environment.gateways?.internal ?? environment.gateway;
  if (entry === undefined) {
    throw new Error(noGateway(environment.name));
  }
  return entry;
}

export function gatewayArgs(
  environment: Environment,
  component: string,
): string[] {
  if (
    component !== "kore-platform-apis" ||
    !featureEnabled(environment, serviceListenerSetsFlag)
  ) {
    return [];
  }
  const gateway = internalGateway(environment);
  const issuer = environment.gateways?.internal?.issuer;
  return [
    "--set-string",
    `internalGateway.name=${gateway.name}`,
    "--set-string",
    `internalGateway.namespace=${gateway.namespace}`,
    "--set",
    `internalGateway.port=${gateway.port}`,
    ...(issuer === undefined
      ? []
      : ["--set-string", `internalGateway.issuer=${issuer}`]),
  ];
}

const sharedGatewayValueKeys: Record<string, string | undefined> = {
  "kore-agent-runtime": "sharedGateway",
  "kore-platform-backstage": "sharedGateway",
  "kore-platform-keycloak": "sharedGateway",
  "kore-golden-path-delivery": "ingress.sharedGateway",
};

const suborgListenerComponents = ["kore-local-tls", "kore-platform-config"];

type Plan = () => { domain: string; organizationId: string };

function suborgGatewayListenersOn(environment: Environment): boolean {
  return (
    featureEnabled(environment, suborgGatewayListenersFlag) &&
    !featureEnabled(environment, serviceListenerSetsFlag)
  );
}

export function sharedGatewayArgs(
  environment: Environment,
  component: string,
  plan: Plan,
): string[] {
  const key = sharedGatewayValueKeys[component];
  if (
    key === undefined ||
    !featureEnabled(environment, platformSharedGatewayFlag)
  ) {
    return [];
  }
  const { domain, organizationId } = plan();
  const servesSuborgs =
    component === "kore-golden-path-delivery" &&
    suborgGatewayListenersOn(environment);
  return [
    ["name", internalGateway(environment).name],
    ["namespace", internalGateway(environment).namespace],
    ...(component === "kore-platform-backstage"
      ? []
      : [["domain", servesSuborgs ? domain : `${organizationId}.${domain}`]]),
    ...routeParent.fields(environment, component),
  ].flatMap(([field, value]) => ["--set-string", `${key}.${field}=${value}`]);
}

export function suborgListenerArgs(
  environment: Environment,
  component: string,
  suborgs: readonly string[],
  plan: Plan,
): string[] {
  if (
    !suborgListenerComponents.includes(component) ||
    !suborgGatewayListenersOn(environment)
  ) {
    return [];
  }
  return [
    "--set-json",
    `suborgListeners.names=${JSON.stringify(suborgs)}`,
    "--set-string",
    `suborgListeners.domain=${plan().domain}`,
  ];
}

export function externalGateway(
  environment: Environment,
): GatewayEntry | undefined {
  return environment.gateways?.external;
}

const externalGatewayComponent = "kore-platform-config";

export function externalStaticListenerArgs(
  environment: Environment,
  component: string,
): string[] {
  if (
    component !== externalGatewayComponent ||
    !featureEnabled(environment, externalGatewayStaticListenerFlag)
  ) {
    return [];
  }
  const issuer = environment.gateways?.external?.issuer;
  if (issuer === undefined) {
    throw new Error(
      `external-gateway-static-listener is on in environment ${environment.name}, which needs an issuer on gateways.external: the external wildcard certificate comes from it; add an issuer to gateways.external, for example letsencrypt-staging, or turn external-gateway-static-listener off`,
    );
  }
  return ["--set-string", `externalGateway.issuer=${issuer}`];
}

export function serviceListenerSetsOn(
  environment: Pick<Environment, "features">,
): boolean {
  return featureEnabled(environment, serviceListenerSetsFlag);
}

export function internalDomain(environment: Environment): string {
  return environment.platform.internalDomain ?? environment.platform.domain;
}

function isPort(value: unknown): boolean {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 65535
  );
}

function entryErrors(
  field: string,
  entry: DeclaredEntry,
  name: string,
  issuer: boolean,
): string[] {
  const where = `in environment ${name}`;
  const errors: string[] = [];
  if (typeof entry.name !== "string" || !dnsLabel.test(entry.name)) {
    errors.push(
      `${field}.name must be a lowercase DNS label, for example kore-gateway, ${where}, got ${JSON.stringify(entry.name)}`,
    );
  }
  if (typeof entry.namespace !== "string" || !dnsLabel.test(entry.namespace)) {
    errors.push(
      `${field}.namespace must be a lowercase DNS label, for example kore-system, ${where}, got ${JSON.stringify(entry.namespace)}`,
    );
  }
  if (!isPort(entry.port)) {
    errors.push(
      `${field}.port must be a whole number from 1 to 65535, for example 443, ${where}, got ${JSON.stringify(entry.port)}`,
    );
  }
  if (
    issuer &&
    (typeof entry.issuer !== "string" || !dnsLabel.test(entry.issuer))
  ) {
    errors.push(
      `${field}.issuer must be a lowercase DNS label naming the certificate issuer, for example kore-local-ca, ${where}, got ${JSON.stringify(entry.issuer)}`,
    );
  }
  return errors;
}

function sameGateway(a: DeclaredEntry, b: DeclaredEntry): boolean {
  return a.name === b.name && a.namespace === b.namespace && a.port === b.port;
}

function presenceErrors(environment: Environment): string[] {
  const { name, gateways, gateway } = environment;
  if (gateways !== undefined) {
    return gateways.internal === undefined ? [missingInternal(name)] : [];
  }
  return gateway === undefined ? [noGateway(name)] : [];
}

function entriesErrors(environment: Environment): string[] {
  const { name, gateways, gateway } = environment;
  const internal = gateways?.internal;
  const external = gateways?.external;
  const errors: string[] = [];
  if (gateway !== undefined) {
    errors.push(...entryErrors("gateway", gateway, name, false));
  }
  if (internal !== undefined) {
    const issuerRequired = !(
      featureEnabled(environment, serviceListenerSetsFlag) &&
      internal.issuer === undefined
    );
    errors.push(
      ...entryErrors("gateways.internal", internal, name, issuerRequired),
    );
  }
  if (external !== undefined) {
    errors.push(...entryErrors("gateways.external", external, name, true));
  }
  if (
    external !== undefined &&
    internal !== undefined &&
    external.name === internal.name
  ) {
    errors.push(
      `gateways.external.name must differ from gateways.internal.name (${internal.name}) in environment ${name}`,
    );
  }
  if (
    gateway !== undefined &&
    internal !== undefined &&
    !sameGateway(gateway, internal)
  ) {
    errors.push(
      `gateway and gateways.internal name different Gateways in environment ${name}: make gateways.internal match gateway (name, namespace and port), or remove gateway`,
    );
  }
  return errors;
}

function domainErrors(environment: Environment): string[] {
  const { name } = environment;
  const where = `in environment ${name}`;
  const platform: DeclaredPlatform | undefined = environment.platform;
  const domain = platform?.domain;
  const declared = platform?.internalDomain;
  if (typeof domain !== "string") {
    return [];
  }
  if (environment.gateways?.external !== undefined) {
    if (declared === undefined) {
      return [
        `platform.internalDomain is required when gateways.external is declared: set it to internal.${domain} ${where}`,
      ];
    }
    return declared === `internal.${domain}`
      ? []
      : [
          `platform.internalDomain must be internal.${domain} when gateways.external is declared, ${where}, got ${JSON.stringify(declared)}`,
        ];
  }
  return declared === undefined || declared === domain
    ? []
    : [
        `platform.internalDomain must equal platform.domain (${domain}) when gateways.external is not declared, ${where}, got ${JSON.stringify(declared)}; remove platform.internalDomain to use the platform domain`,
      ];
}

function listenerSetIssuerErrors(environment: Environment): string[] {
  return featureEnabled(environment, serviceListenerSetsFlag) &&
    environment.gateways?.internal?.issuer === undefined
    ? [listenerSetsIssuer(environment.name)]
    : [];
}

export function gatewayErrors(environment: Environment): string[] {
  return [
    ...presenceErrors(environment),
    ...entriesErrors(environment),
    ...domainErrors(environment),
    ...listenerSetIssuerErrors(environment),
    ...externalGatewaySuborgRoutesErrors(environment),
    ...routeParent.errors(environment),
  ];
}
