import { expect, test } from "vitest";
import type { ChartDeliveryValues } from "../config/index.js";
import { externalGatewayIssuerDeliveryArgs } from "./external-gateway-issuer-args.js";

const delivery: ChartDeliveryValues = {
  charts: {},
  namespaces: {},
  gatewayClassName: "istio",
  platformDomain: "kore.internal",
  platformHostname: "*.platform.kore.internal",
};

test("externalGatewayIssuerDeliveryArgs passes the external gateway issuer to the chart as a string, so the chart names its ClusterIssuer", () => {
  expect(
    externalGatewayIssuerDeliveryArgs({
      ...delivery,
      externalGatewayIssuer: "letsencrypt-production",
    }),
  ).toEqual(["--set-string", "externalGatewayIssuer=letsencrypt-production"]);
});

test("externalGatewayIssuerDeliveryArgs gives no arguments while the external gateway issuer is not set, so the render without it is unchanged", () => {
  expect(externalGatewayIssuerDeliveryArgs(delivery)).toEqual([]);
});
