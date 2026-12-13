import { expect, test } from "vitest";
import type { ChartDeliveryValues } from "../config/index.js";
import { externalGatewayIssuerDeliveryArgs } from "./external-gateway-issuer-args.js";
import { fakeRepository } from "./platform-support.js";

const delivery: ChartDeliveryValues = {
  charts: {},
  namespaces: {},
  gatewayClassName: "istio",
  platformDomain: "kore.internal",
  platformHostname: "*.platform.kore.internal",
};

const withFlag = (on: boolean | undefined) =>
  fakeRepository({
    features:
      on === undefined ? {} : { "external-gateway-static-listener": on },
  });

test("externalGatewayIssuerDeliveryArgs gives no arguments while external-gateway-static-listener is off, so the chart keeps its render without the issuer", () => {
  expect(
    externalGatewayIssuerDeliveryArgs(withFlag(false), {
      ...delivery,
      externalGatewayIssuer: "letsencrypt-production",
    }),
  ).toEqual([]);
});

test("externalGatewayIssuerDeliveryArgs passes the external gateway issuer to the chart as a string while external-gateway-static-listener is on, so the chart names its ClusterIssuer", () => {
  expect(
    externalGatewayIssuerDeliveryArgs(withFlag(true), {
      ...delivery,
      externalGatewayIssuer: "letsencrypt-production",
    }),
  ).toEqual(["--set-string", "externalGatewayIssuer=letsencrypt-production"]);
});

test("externalGatewayIssuerDeliveryArgs gives no arguments while the external gateway issuer is not set, even with external-gateway-static-listener on", () => {
  expect(externalGatewayIssuerDeliveryArgs(withFlag(true), delivery)).toEqual(
    [],
  );
});
