import { loadRepository, type Repository } from "../config/index.js";

const gatewayFlags = [
  "ingress-agentgateway",
  "gateway-class-change-release",
  "gateway-rollback-order",
  "agentgateway-mesh-enrollment",
  "registry-by-name",
  "database-routes",
  "otlp-route",
  "platform-dns",
  "platform-portal",
  "drift-listing-mappings",
] as const;

const localGatewayFlag = "suborg-gateway-listeners";

export function withGatewayFlagsOff(repository: Repository): Repository {
  const features: Record<string, boolean> = {
    ...repository.environment.features,
  };
  for (const flag of gatewayFlags) {
    features[flag] = false;
  }
  if (features[localGatewayFlag] !== undefined) {
    features[localGatewayFlag] = false;
  }
  return {
    ...repository,
    environment: { ...repository.environment, features },
  };
}

export function withPlatformDnsOn(repository: Repository): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, "platform-dns": true },
    },
  };
}

export function withDriftListingMappingsOff(
  repository: Repository,
): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "drift-listing-mappings": false,
      },
    },
  };
}

export async function loadLocalGatewayFlagsOff(): Promise<Repository> {
  return withGatewayFlagsOff(await loadRepository("local"));
}
