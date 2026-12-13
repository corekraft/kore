import { featureEnabled, overlayMirrorValuesFlag } from "./features.js";
import type { Environment } from "./types.js";

const componentValuesOnMain = ["kore-image-policy", "sealed-secrets"];

const nonprodName = "nonprod";
const nonprodPlaceholders = {
  domain: "kore.internal",
  internalDomain: "internal.kore.internal",
  externalIssuer: "letsencrypt-staging",
};

export function gateOverlayMirrorValues(environment: Environment): Environment {
  if (
    environment.features?.[overlayMirrorValuesFlag] === undefined ||
    featureEnabled(environment, overlayMirrorValuesFlag)
  ) {
    return environment;
  }
  const gated: Environment = { ...environment };
  delete gated.platformMirror;
  delete gated.enrollmentExemptions;
  delete gated.componentSources;
  if (environment.componentValues) {
    gated.componentValues = Object.fromEntries(
      Object.entries(environment.componentValues).filter(([component]) =>
        componentValuesOnMain.includes(component),
      ),
    );
  }
  return holdNonprodPlaceholders(gated);
}

function holdNonprodPlaceholders(environment: Environment): Environment {
  if (environment.name !== nonprodName || environment.platform === undefined) {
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
