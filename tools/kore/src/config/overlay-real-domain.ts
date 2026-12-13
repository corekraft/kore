import { featureEnabled, overlayRealDomainFlag } from "./features.js";
import type { Environment } from "./types.js";

type HeldValues = {
  domain: string;
  internalDomain: string;
  externalIssuer?: string;
};

const heldValuesByEnvironment: ReadonlyMap<string, HeldValues> = new Map([
  [
    "nonprod",
    {
      domain: "kore.internal",
      internalDomain: "internal.kore.internal",
      externalIssuer: "letsencrypt-staging",
    },
  ],
  [
    "prod",
    {
      domain: "kore.internal",
      internalDomain: "internal.kore.internal",
    },
  ],
]);

export function gateOverlayRealDomain(environment: Environment): Environment {
  const held = heldValuesByEnvironment.get(environment.name);
  if (
    held === undefined ||
    environment.platform === undefined ||
    environment.features?.[overlayRealDomainFlag] === undefined ||
    featureEnabled(environment, overlayRealDomainFlag)
  ) {
    return environment;
  }
  const withPlatform: Environment = {
    ...environment,
    platform: {
      ...environment.platform,
      domain: held.domain,
      internalDomain: held.internalDomain,
    },
  };
  if (
    held.externalIssuer === undefined ||
    environment.gateways?.external === undefined
  ) {
    return withPlatform;
  }
  return {
    ...withPlatform,
    gateways: {
      ...environment.gateways,
      external: {
        ...environment.gateways.external,
        issuer: held.externalIssuer,
      },
    },
  };
}
