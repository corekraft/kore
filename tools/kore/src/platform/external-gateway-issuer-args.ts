import type { ChartDeliveryValues, Repository } from "../config/index.js";

export function externalGatewayIssuerDeliveryArgs(
  repository: Repository,
  delivery: ChartDeliveryValues,
): string[] {
  if (
    repository.environment.features?.["external-gateway-static-listener"] !==
      true ||
    delivery.externalGatewayIssuer === undefined
  ) {
    return [];
  }
  return [
    "--set-string",
    `externalGatewayIssuer=${delivery.externalGatewayIssuer}`,
  ];
}
