// Docs: docs/decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md
import { expect, test } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { platformHelmArgs } from "./platform-domain.js";

// Issue 1634: with service-listener-sets on, platformHelmArgs hands the platform-apis chart the
// internal Gateway each suborg's ListenerSet attaches to, and the issuer its wildcard Certificate
// comes from. The chart names none of them itself. Off, none is passed.

const gateway = {
  name: "kore-gateway",
  namespace: "kore-system",
  port: 443,
  issuer: "kore-local-ca",
};

/** The internal Gateway arguments the platform-apis chart is handed. */
function internalGatewayArgs(args: string[]): string[] {
  return args.filter((arg) => arg.startsWith("internalGateway."));
}

test("with service-listener-sets on, the platform-apis chart is handed the internal Gateway and its issuer, as set and set-string pairs", () => {
  const environment = fakeEnvironment({
    platform: { domain: "kore.internal", organizationId: "platform" },
    features: {
      "service-listener-sets": true,
      "platform-shared-gateway": true,
    },
    gateways: { internal: gateway },
  });
  const args = platformHelmArgs(environment, "kore-platform-apis");
  expect(args.join(" ")).toContain(
    "--set-string internalGateway.name=kore-gateway --set-string internalGateway.namespace=kore-system --set internalGateway.port=443 --set-string internalGateway.issuer=kore-local-ca",
  );
  expect(internalGatewayArgs(args)).toEqual([
    "internalGateway.name=kore-gateway",
    "internalGateway.namespace=kore-system",
    "internalGateway.port=443",
    "internalGateway.issuer=kore-local-ca",
  ]);
});

test("with service-listener-sets off the platform-apis chart is handed no internal Gateway argument", () => {
  const environment = fakeEnvironment({
    platform: { domain: "kore.internal", organizationId: "platform" },
    features: {
      "service-listener-sets": false,
      "platform-shared-gateway": true,
    },
    gateways: { internal: gateway },
  });
  expect(
    internalGatewayArgs(platformHelmArgs(environment, "kore-platform-apis")),
  ).toEqual([]);
});

test("with service-listener-sets on, an environment that names its Gateway only in the single field passes no issuer, so the chart refuses to render without one", () => {
  const environment = fakeEnvironment({
    platform: { domain: "kore.internal", organizationId: "platform" },
    features: {
      "service-listener-sets": true,
      "platform-shared-gateway": true,
    },
    gateway: { name: "kore-gateway", namespace: "kore-system", port: 443 },
  });
  expect(
    internalGatewayArgs(platformHelmArgs(environment, "kore-platform-apis")),
  ).toEqual([
    "internalGateway.name=kore-gateway",
    "internalGateway.namespace=kore-system",
    "internalGateway.port=443",
  ]);
});

test("the internal Gateway arguments go to the platform-apis chart only, never to another component", () => {
  const environment = fakeEnvironment({
    platform: { domain: "kore.internal", organizationId: "platform" },
    features: {
      "service-listener-sets": true,
      "platform-shared-gateway": true,
    },
    gateways: { internal: gateway },
  });
  expect(
    internalGatewayArgs(
      platformHelmArgs(environment, "kore-platform-backstage"),
    ),
  ).toEqual([]);
});
