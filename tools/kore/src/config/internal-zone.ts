import { featureEnabled, platformHostnameOwnershipFlag } from "./features.js";
import { internalDomainOf, platformPlan } from "./platform-domain.js";
import { suborgDefaultZone } from "./suborg-names.js";
import type { Environment } from "./types.js";

export const internalZoneDefault = (
  organization: string,
  internalDomain: string,
): string => `${organization}.${internalDomain}`;

export interface InternalZoneInput {
  file: string;
  organization: string;
  manifest: unknown;
  zone: string;
  domain: string;
  internalDomain: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export interface SuborgInternalZoneInput {
  environment: Environment;
  env?: NodeJS.ProcessEnv | undefined;
  file: string;
  organization: string;
  manifest: unknown;
}

export function suborgInternalZoneErrors(
  input: SuborgInternalZoneInput,
): string[] {
  const { environment, env, file, organization, manifest } = input;
  if (!featureEnabled(environment, platformHostnameOwnershipFlag)) {
    return [];
  }
  const { domain } = platformPlan(environment, env);
  return internalZoneErrors({
    file,
    organization,
    manifest,
    zone: suborgDefaultZone(organization, domain),
    domain,
    internalDomain: internalDomainOf(environment, env),
  });
}

export function internalZoneErrors(input: InternalZoneInput): string[] {
  const { file, organization, manifest, zone, domain, internalDomain } = input;
  if (!isRecord(manifest)) {
    return [];
  }
  const spec = isRecord(manifest.spec) ? manifest.spec : {};
  const declared = spec.internalZone;
  const fallback = internalZoneDefault(organization, internalDomain);
  const at = `${file}.spec.internalZone`;
  const setDefault = `set it to ${fallback}, the suborg's default internal zone`;
  if (declared === undefined) {
    return [
      `${at}: is required while platform-hostname-ownership is on; ${setDefault}`,
    ];
  }
  if (typeof declared !== "string") {
    return [`${at}: must be a string, ${setDefault}`];
  }
  if (internalDomain !== domain && declared === zone) {
    return [
      `${at} "${declared}" equals the public zone ${zone}: the two zones of one organization never coincide on a platform with an external Gateway; ${setDefault}`,
    ];
  }
  if (!declared.endsWith(`.${internalDomain}`)) {
    return [
      `${at} "${declared}" is outside the internal domain ${internalDomain}: ${setDefault}`,
    ];
  }
  if (declared !== fallback) {
    return [
      `${at} "${declared}" must be the suborg's default internal zone ${fallback}: a suborg's internal zone is <suborg>.${internalDomain}; set it to ${fallback}`,
    ];
  }
  return [];
}
