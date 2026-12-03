import {
  hostnameClaimErrors,
  type ClaimEnvironment,
  type ServiceClaim,
} from "./hostname-claims.js";
import { externalGateway, serviceListenerSetsOn } from "./gateways.js";
import { suborgRecords } from "./organization-records.js";
import { platformPlan } from "./platform-domain.js";
import {
  readReservedHostnames,
  reservedCoverageErrors,
  reservedHostnamesPath,
} from "./reserved-hostnames.js";
import { placeholderPlatformDomain } from "./service-names.js";
import { reservedSuborgNames } from "./suborg-names.js";
import type { Environment } from "./types.js";

export interface HostnameCheck {
  root: string;
  environment: Environment;
  env?: NodeJS.ProcessEnv | undefined;
  catalogNamespaces: readonly string[];
}

export interface ParsedService {
  file: string;
  manifest: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function claimOf(name: string, service: ParsedService): ServiceClaim {
  const spec =
    isRecord(service.manifest) && isRecord(service.manifest.spec)
      ? service.manifest.spec
      : {};
  return {
    file: service.file,
    name,
    organization: spec.organization,
    gateway: spec.gateway,
    hostnames: spec.hostnames,
  };
}

export async function hostnameFileErrors(
  check: HostnameCheck,
  services: ReadonlyMap<string, ParsedService>,
): Promise<string[]> {
  const { root, environment, env, catalogNamespaces } = check;
  const reserved = await readReservedHostnames(root);
  const coverage = reservedCoverageErrors(
    reservedHostnamesPath,
    reserved.names,
    [...reservedSuborgNames(catalogNamespaces)],
  );
  const plan = platformPlan(environment, env);
  const external = externalGateway(environment) !== undefined;
  const claimEnvironment: ClaimEnvironment = {
    domain: plan.domain,
    internalDomain: external ? `internal.${plan.domain}` : plan.domain,
    externalGateway: external,
    placeholder: plan.domain === placeholderPlatformDomain,
  };
  const claims = [...services].map(([name, service]) => claimOf(name, service));
  const suborgs = await suborgRecords(root, environment);
  const claimErrors = hostnameClaimErrors({
    environment: claimEnvironment,
    services: claims,
    suborgs,
    reserved: reserved.names,
    sandboxRule: serviceListenerSetsOn(environment),
  });
  return [
    ...reserved.errors,
    ...coverage,
    ...withoutRunTimeDomain(claimErrors, plan.domain),
  ];
}

const hiddenPlatformDomain = "<platform domain>";

const asciiLower = (text: string): string =>
  text.replace(/[A-Z]/g, (letter) => letter.toLowerCase());

function replaceIgnoringAsciiCase(
  text: string,
  needle: string,
  replacement: string,
): string {
  const folded = asciiLower(text);
  const target = asciiLower(needle);
  const parts: string[] = [];
  let from = 0;
  let at = folded.indexOf(target);
  while (at !== -1) {
    parts.push(text.slice(from, at), replacement);
    from = at + target.length;
    at = folded.indexOf(target, from);
  }
  parts.push(text.slice(from));
  return parts.join("");
}

function withoutRunTimeDomain(
  messages: readonly string[],
  domain: string,
): string[] {
  if (domain === placeholderPlatformDomain) {
    return [...messages];
  }
  return messages.map((message) =>
    replaceIgnoringAsciiCase(message, domain, hiddenPlatformDomain),
  );
}
