import { expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { featureEnabled } from "./features.js";
import { sharedGatewayArgs } from "./gateways.js";
import { fields } from "./gateways-route-external-parent.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(() => true),
  platformSharedGatewayFlag: "platform-shared-gateway",
  serviceListenerSetsFlag: "service-listener-sets",
  suborgGatewayListenersFlag: "suborg-gateway-listeners",
  externalGatewayStaticListenerFlag: "external-gateway-static-listener",
}));
vi.mock("./gateways-suborg-routes.js", () => ({
  externalGatewaySuborgRoutesErrors: vi.fn(() => []),
}));
vi.mock("./gateways-route-external-parent.js", () => ({
  errors: vi.fn(() => []),
  fields: vi.fn(() => []),
}));

const environment = fakeEnvironment({
  name: "nonprod",
  gateway: { namespace: "kore-system", name: "kore-gateway", port: 443 },
});
const plan = () => ({ domain: "kore.internal", organizationId: "platform" });

test("the delivery chart's shared Gateway values end with the fields the external parent helper returns", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(fields).mockReturnValueOnce([
    ["externalParent.name", "kore-gateway-external"],
  ]);
  const args = sharedGatewayArgs(
    environment,
    "kore-golden-path-delivery",
    plan,
  );
  expect(args.slice(-2)).toEqual([
    "--set-string",
    "ingress.sharedGateway.externalParent.name=kore-gateway-external",
  ]);
  expect(fields).toHaveBeenLastCalledWith(
    environment,
    "kore-golden-path-delivery",
  );
});

test("with platform-shared-gateway off no shared Gateway value is handed over, so no external parent either", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(
    sharedGatewayArgs(environment, "kore-golden-path-delivery", plan),
  ).toEqual([]);
});

test("the agent-runtime chart is handed the shared Gateway and the zone of the platform organization", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(sharedGatewayArgs(environment, "kore-agent-runtime", plan)).toEqual([
    "--set-string",
    "sharedGateway.name=kore-gateway",
    "--set-string",
    "sharedGateway.namespace=kore-system",
    "--set-string",
    "sharedGateway.domain=platform.kore.internal",
  ]);
});
