import { expect, test } from "vitest";
import { replaceGatewayPort } from "./agent-substrate-egress-grants-support.js";

test("refuses a missing or non-number gateway port and a render with no port occurrence", () => {
  expect(() => replaceGatewayPort("port: 4242\n", undefined)).toThrow(
    /missing or not a number/,
  );
  expect(() => replaceGatewayPort("port: 4242\n", "4242")).toThrow(
    /missing or not a number/,
  );
  expect(() => replaceGatewayPort("port: 443\n", 4242)).toThrow(
    /__GATEWAY_PORT__/,
  );
});
