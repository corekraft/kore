import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import {
  gatewayArgs,
  internalGateway,
  sharedGatewayArgs,
  suborgListenerArgs,
} from "./gateways.js";
import { platformHelmArgs } from "./platform-domain.js";

vi.mock("./gateways.js", () => ({
  externalGateway: vi.fn(),
  externalStaticListenerArgs: vi.fn(() => []),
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

test("platformHelmArgs hands both shared Gateway helpers the component and the platform plan, and appends the suborg listener arguments last", () => {
  vi.mocked(gatewayArgs).mockReturnValue([]);
  vi.mocked(sharedGatewayArgs).mockReturnValueOnce(["shared-gateway-arg"]);
  vi.mocked(suborgListenerArgs).mockReturnValueOnce(["suborg-listener-arg"]);
  expect(
    platformHelmArgs(environment, "kore-local-tls", {}, ["canary"]),
  ).toEqual([
    "--set-string",
    "gateway.hostname=kore.internal",
    "shared-gateway-arg",
    "suborg-listener-arg",
  ]);
  expect(sharedGatewayArgs).toHaveBeenLastCalledWith(
    environment,
    "kore-local-tls",
    expect.any(Function),
  );
  expect(suborgListenerArgs).toHaveBeenLastCalledWith(
    environment,
    "kore-local-tls",
    ["canary"],
    expect.any(Function),
  );
  const plan = vi.mocked(suborgListenerArgs).mock.lastCall?.[3];
  expect(plan?.()).toEqual({
    domain: "kore.internal",
    organizationId: "platform",
  });
});
