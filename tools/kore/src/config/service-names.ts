export const placeholderPlatformDomain = "kore.internal";

export type GatewayChoice = "internal" | "external";

export interface ServiceNameInput {
  name: string;
  organization: string;
  gateway: GatewayChoice;
  hostnames: readonly string[];
  domain: string;
  internalDomain: string;
}

export interface ServiceNames {
  internal: string;
  defaultPublic: string | undefined;
  publicNames: string[];
  claimed: string[];
}

export const suborgZone = (organization: string, domain: string): string =>
  `${organization}.${domain}`;

export function isClaim(
  host: string,
  organization: string,
  domain: string,
): boolean {
  const suffix = `.${domain}`;
  if (!host.endsWith(suffix)) {
    return false;
  }
  const rest = host.slice(0, -suffix.length);
  return !rest.includes(".") && rest !== organization;
}

export function serviceNames(input: ServiceNameInput): ServiceNames {
  const { name, organization, gateway, hostnames, domain, internalDomain } =
    input;
  const internal = `${name}.${organization}.${internalDomain}`;
  const defaultPublic =
    gateway === "external" && hostnames.length === 0
      ? `${name}.${organization}.${domain}`
      : undefined;
  const publicNames: string[] = [...hostnames];
  if (publicNames.length === 0 && defaultPublic !== undefined) {
    publicNames.push(defaultPublic);
  }
  const claimed = publicNames.filter((host) =>
    isClaim(host, organization, domain),
  );
  return { internal, defaultPublic, publicNames, claimed };
}
