import type { ChartDeliveryValues } from "../config/index.js";

export function externalGatewayIssuerDeliveryArgs(
  delivery: ChartDeliveryValues,
): string[] {
  if (delivery.externalGatewayIssuer === undefined) {
    return [];
  }
  return [
    "--set-string",
    `externalGatewayIssuer=${delivery.externalGatewayIssuer}`,
  ];
}
