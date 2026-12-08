import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { gatewayArgs, internalGateway } from "./gateways.js";
import { platformHelmArgs } from "./platform-domain.js";

vi.mock("./gateways.js", () => ({
  externalGateway: vi.fn(),
  gatewayArgs: vi.fn(),
  internalGateway: vi.fn(),
  sharedGatewayArgs: vi.fn(() => []),
  suborgListenerArgs: vi.fn(() => []),
}));

const gateway = { name: "kore-gateway", namespace: "kore-system", port: 443 };

const environment = fakeEnvironment({
  platform: { domain: "kore.internal", organizationId: "platform" },
  gateway,
});

const internalGatewayArgs = [
  "--set-string",
  "internalGateway.name=kore-gateway",
  "--set-string",
  "internalGateway.issuer=kore-local-ca",
];

beforeEach(() => {
  vi.mocked(internalGateway).mockReturnValue(gateway);
});

test("platformHelmArgs passes the platform-apis chart the arguments gatewayArgs returns, in order", () => {
  vi.mocked(gatewayArgs).mockReturnValue(internalGatewayArgs);
  expect(
    platformHelmArgs(environment, "kore-platform-apis").join(" "),
  ).toContain(internalGatewayArgs.join(" "));
  expect(gatewayArgs).toHaveBeenCalledWith(environment, "kore-platform-apis");
});

test("platformHelmArgs adds no internal Gateway argument when gatewayArgs returns none", () => {
  vi.mocked(gatewayArgs).mockReturnValue([]);
  expect(
    platformHelmArgs(environment, "kore-platform-apis").filter((arg) =>
      arg.startsWith("internalGateway."),
    ),
  ).toEqual([]);
});
