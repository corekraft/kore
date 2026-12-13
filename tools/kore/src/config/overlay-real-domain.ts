import { featureEnabled, overlayRealDomainFlag } from "./features.js";
import type { Environment } from "./types.js";

const nonprodName = "nonprod";
const nonprodPlaceholders = {
  domain: "kore.internal",
  internalDomain: "internal.kore.internal",
  externalIssuer: "letsencrypt-staging",
};

export function gateOverlayRealDomain(environment: Environment): Environment {
  if (
    environment.name !== nonprodName ||
    environment.platform === undefined ||
    environment.features?.[overlayRealDomainFlag] === undefined ||
    featureEnabled(environment, overlayRealDomainFlag)
  ) {
    return environment;
  }
  const held: Environment = {
    ...environment,
    platform: {
      ...environment.platform,
      domain: nonprodPlaceholders.domain,
      internalDomain: nonprodPlaceholders.internalDomain,
    },
  };
  if (environment.gateways?.external === undefined) {
    return held;
  }
  return {
    ...held,
    gateways: {
      ...environment.gateways,
      external: {
        ...environment.gateways.external,
        issuer: nonprodPlaceholders.externalIssuer,
      },
    },
  };
}
