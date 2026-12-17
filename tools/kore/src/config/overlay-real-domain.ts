import {
  featureEnabled,
  overlayRealDomainFlag,
  overlayRealDomainProdFlag,
} from "./features.js";
import type { Environment } from "./types.js";

type HeldValues = {
  flag: string;
  domain: string;
  internalDomain: string;
  externalIssuer?: string;
  heldComponentValues?: readonly string[];
};

const heldValuesByEnvironment: ReadonlyMap<string, HeldValues> = new Map([
  [
    "nonprod",
    {
      flag: overlayRealDomainFlag,
      domain: "kore.internal",
      internalDomain: "internal.kore.internal",
      externalIssuer: "letsencrypt-staging",
      heldComponentValues: ["kore-local-tls"],
    },
  ],
  [
    "prod",
    {
      flag: overlayRealDomainProdFlag,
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
    environment.features?.[held.flag] === undefined ||
    featureEnabled(environment, held.flag)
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
  const withGateways =
    held.externalIssuer === undefined ||
    environment.gateways?.external === undefined
      ? withPlatform
      : {
          ...withPlatform,
          gateways: {
            ...environment.gateways,
            external: {
              ...environment.gateways.external,
              issuer: held.externalIssuer,
            },
          },
        };
  return withoutHeldComponentValues(withGateways, held.heldComponentValues);
}

function withoutHeldComponentValues(
  environment: Environment,
  held: readonly string[] | undefined,
): Environment {
  if (held === undefined || environment.componentValues === undefined) {
    return environment;
  }
  return {
    ...environment,
    componentValues: Object.fromEntries(
      Object.entries(environment.componentValues).filter(
        ([component]) => !held.includes(component),
      ),
    ),
  };
}
