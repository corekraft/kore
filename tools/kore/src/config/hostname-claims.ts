import { platformDomainVariable } from "./run-time-domain.js";
import {
  isClaim,
  placeholderPlatformDomain,
  suborgZone,
} from "./service-names.js";

export interface ClaimEnvironment {
  domain: string;
  internalDomain: string;
  externalGateway: boolean;
  placeholder: boolean;
}

export interface ServiceClaim {
  file: string;
  name: string;
  organization: unknown;
  gateway: unknown;
  hostnames: unknown;
}

export interface SuborgRecord {
  name: string;
  file: string;
  sandbox: boolean;
}

export interface HostnameClaimInput {
  environment: ClaimEnvironment;
  services: readonly ServiceClaim[];
  suborgs: readonly SuborgRecord[];
  reserved: ReadonlySet<string>;
  sandboxRule: boolean;
}

export const reservedHostnamesFile = "infra/catalog/reserved-hostnames.json";

const dnsLabel = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;
const ipv4 = /^\d{1,3}(\.\d{1,3}){3}$/;

interface Held {
  file: string;
  name: string;
  organization: string;
}

const organizationOf = (service: ServiceClaim): string =>
  typeof service.organization === "string" ? service.organization : "";

function under(host: string, base: string): string | undefined {
  const suffix = `.${base}`;
  return host.endsWith(suffix) ? host.slice(0, -suffix.length) : undefined;
}

export function formError(host: unknown, at: string): string[] {
  if (typeof host !== "string") {
    return [
      `${at} must be a string: a label such as login, or a full hostname under another domain`,
    ];
  }
  if (host !== host.toLowerCase()) {
    return [`${at} "${host}" must be lowercase; write "${host.toLowerCase()}"`];
  }
  if (host.includes("*")) {
    return [
      `${at} "${host}" is a wildcard: wildcards are refused in v1; list the exact name, for example login`,
    ];
  }
  if (ipv4.test(host) || host.includes(":")) {
    return [
      `${at} "${host}" is an IP address: list a DNS name, for example login`,
    ];
  }
  const labels = host.split(".");
  if (!labels.every((label) => dnsLabel.test(label))) {
    return [
      `${at} "${host}" must be a lowercase DNS name of letters, digits and hyphens: a label such as login, or a full hostname under another domain`,
    ];
  }
  if (labels.some((label) => label.startsWith("xn--"))) {
    return [
      `${at} "${host}" is a punycode (xn--) name: punycode names are refused in v1; list the name in plain letters and digits, for example login`,
    ];
  }
  return [];
}

function labelOf(host: string, domain: string): string | undefined {
  const rest = under(host.toLowerCase(), domain);
  if (
    rest === undefined ||
    rest.includes(".") ||
    !dnsLabel.test(rest) ||
    rest.startsWith("xn--")
  ) {
    return undefined;
  }
  return rest;
}

export interface ResolvedHostname {
  name: string;
  foreign: boolean;
}

export function resolveHostname(
  host: string,
  domain: string,
): ResolvedHostname {
  if (!host.includes(".")) {
    return { name: `${host}.${domain}`, foreign: false };
  }
  const inPlatformDomain = host === domain || host.endsWith(`.${domain}`);
  return { name: host, foreign: !inPlatformDomain };
}

function gatewayErrors(
  service: ServiceClaim,
  environment: ClaimEnvironment,
): string[] {
  if (service.gateway !== "external") {
    return [];
  }
  const errors: string[] = [];
  if (!environment.externalGateway) {
    errors.push(
      `${service.file}: spec.gateway is external, but the environment declares no external Gateway: declare gateways.external in the environment, or set spec.gateway to internal`,
    );
  }
  if (environment.placeholder) {
    errors.push(
      `${service.file}: spec.gateway is external while the platform domain is the placeholder ${placeholderPlatformDomain}: set ${platformDomainVariable} in the shell that runs kore to the platform domain (ADR 0164)`,
    );
  }
  return errors;
}

interface Scope {
  at: string;
  base: string;
  organization: string;
  organizations: ReadonlySet<string>;
  reserved: ReadonlySet<string>;
  domain: string;
}

function zoneError(host: string, scope: Scope): string | undefined {
  const { at, base, organization, organizations, reserved, domain } = scope;
  const rest = under(host, base);
  if (rest === undefined) {
    return undefined;
  }
  const parts = rest.split(".");
  if (parts.length >= 2) {
    const zone = parts[parts.length - 1] ?? "";
    if (zone === organization) {
      return undefined;
    }
    if (organizations.has(zone)) {
      return `${at} "${host}" is in the zone of ${zone} (${suborgZone(zone, base)}), another organization's zone: list a name in ${suborgZone(organization, base)} or directly under ${base}, for example login.${base}`;
    }
    return `${at} "${host}" is under ${zone}.${base}, which no organization owns: name a host directly under ${base}, for example login.${base}, or a name in your own zone, for example shop.${suborgZone(organization, base)}`;
  }
  if (rest === organization) {
    return undefined;
  }
  if (base !== domain) {
    return `${at} "${host}" is directly under ${base}, outside any organization's zone: name a host in ${suborgZone(organization, base)}, for example shop.${suborgZone(organization, base)}`;
  }
  if (organizations.has(rest)) {
    return `${at} "${host}" is the name of organization ${rest}, whose zone is ${suborgZone(rest, domain)}: a claim cannot take an organization's name; choose a name that no organization uses, for example ${rest}-team.${domain}`;
  }
  if (reserved.has(rest)) {
    return `${at} "${host}" is a reserved name: ${rest} cannot be claimed; the reserved names are in ${reservedHostnamesFile}; choose another name, for example ${rest}-app.${domain}`;
  }
  return undefined;
}

function entryFormErrors(host: unknown, at: string, domain: string): string[] {
  const label = typeof host === "string" ? labelOf(host, domain) : undefined;
  if (label !== undefined) {
    return [
      `${at} is a full hostname under the platform domain: write the label alone, "${label}", and the platform domain is added to it`,
    ];
  }
  const form = formError(host, at);
  if (form.length > 0) {
    return form;
  }
  if (host === domain) {
    return [
      `${at} is the apex of the platform domain: the apex is refused; write a label, for example login`,
    ];
  }
  return [];
}

function sandboxError(
  name: string,
  { at, base, organization }: Pick<Scope, "at" | "base" | "organization">,
  input: HostnameClaimInput,
): string | undefined {
  const rest = under(name, base) ?? "";
  const own = rest === organization || rest.endsWith(`.${organization}`);
  const sandbox = input.suborgs.some(
    (suborg) => suborg.name === organization && suborg.sandbox,
  );
  if (!input.sandboxRule || !sandbox || own || rest === "") {
    return undefined;
  }
  const zone = suborgZone(organization, base);
  return `${at} "${name}" is outside the zone of sandbox suborg ${organization}: a sandbox suborg may not claim outside its own zone ${zone}, so an experiment cannot take a shared name: name a host in ${zone}, for example shop.${zone}`;
}

function hostnameErrors(
  service: ServiceClaim,
  input: HostnameClaimInput,
  organizations: ReadonlySet<string>,
  held: Map<string, Held>,
): string[] {
  const { environment, reserved } = input;
  const { domain, internalDomain } = environment;
  if (!Array.isArray(service.hostnames)) {
    return [];
  }
  const external = service.gateway === "external";
  const base = external ? domain : internalDomain;
  const organization = organizationOf(service);
  const errors: string[] = [];
  service.hostnames.forEach((host: unknown, index) => {
    const at = `${service.file}: spec.hostnames[${index}]`;
    const form = entryFormErrors(host, at, domain);
    if (form.length > 0 || typeof host !== "string") {
      errors.push(...form);
      return;
    }
    const { name } = resolveHostname(host, domain);
    if (name === base) {
      errors.push(
        `${at} "${name}" is the apex of ${base}: the apex is refused; list a name under it, for example login.${base}`,
      );
      return;
    }
    if (under(name, base) === undefined) {
      if (!external) {
        errors.push(
          `${at} "${name}" is under another domain: gateway internal serves names under ${internalDomain}; set gateway external, or list a name under ${internalDomain}`,
        );
      }
      return;
    }
    const refusal =
      sandboxError(name, { at, base, organization }, input) ??
      zoneError(name, {
        at,
        base,
        organization,
        organizations,
        reserved,
        domain,
      });
    if (refusal !== undefined) {
      errors.push(refusal);
      return;
    }
    if (base !== domain || !isClaim(name, organization, domain)) {
      return;
    }
    const holder = held.get(name);
    if (holder === undefined) {
      held.set(name, { file: service.file, name: service.name, organization });
    } else if (holder.file === service.file) {
      errors.push(`${at} "${name}" is listed twice: remove the repeat`);
    } else {
      errors.push(
        `${at} "${name}" is already claimed by ${holder.file} (service ${holder.name} in suborg ${holder.organization}): the first claim holds a name exclusively; remove it from this record or choose another name`,
      );
    }
  });
  return errors;
}

function suborgErrors(
  suborgs: readonly SuborgRecord[],
  services: readonly ServiceClaim[],
  domain: string,
): string[] {
  return suborgs.flatMap((suborg) => {
    const host = `${suborg.name}.${domain}`;
    const holder = services.find(
      (service) =>
        Array.isArray(service.hostnames) &&
        service.hostnames.includes(suborg.name) &&
        isClaim(host, organizationOf(service), domain),
    );
    if (holder === undefined) {
      return [];
    }
    return [
      `${suborg.file}: suborg ${suborg.name} is named like the hostname ${host} claimed by ${holder.file} (service ${holder.name}): a suborg cannot take a name that a service claims; rename the suborg, or remove the claim`,
    ];
  });
}

export function hostnameClaimErrors(input: HostnameClaimInput): string[] {
  const { environment, services, suborgs } = input;
  const organizations = new Set([
    ...suborgs.map((suborg) => suborg.name),
    "platform",
  ]);
  const held = new Map<string, Held>();
  const errors = services.flatMap((service) => [
    ...gatewayErrors(service, environment),
    ...hostnameErrors(service, input, organizations, held),
  ]);
  return [...errors, ...suborgErrors(suborgs, services, environment.domain)];
}
