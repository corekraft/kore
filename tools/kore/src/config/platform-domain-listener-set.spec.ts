// Docs: docs/decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md
import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { gatewayArgs, internalGateway } from "./gateways.js";
import { platformHelmArgs } from "./platform-domain.js";

// Issue 1634: platformHelmArgs hands the platform-apis chart whatever gatewayArgs returns. This
// unit only splices that result in, so gatewayArgs is mocked; its flag and issuer rules are
// tested in gateways.spec.ts (ADR 0098).
vi.mock("./gateways.js", () => ({
  externalGateway: vi.fn(),
  gatewayArgs: vi.fn(),
  internalGateway: vi.fn(),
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
