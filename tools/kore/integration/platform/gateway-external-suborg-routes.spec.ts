import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { render } from "./gateway-service-support.js";

const externalGatewayFlags = {
  "platform-shared-gateway": true,
  "service-listener-sets": true,
  "external-gateway": true,
};

function withFeatures(
  repository: Repository,
  features: Record<string, boolean>,
): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, ...features },
    },
  };
}

function documentNamed(output: string, kind: string, name: string): string {
  const found = output
    .split(/^---$/m)
    .find(
      (document) =>
        new RegExp(`^kind: ${kind}$`, "m").test(document) &&
        new RegExp(`^  name: ${name}$`, "m").test(document),
    );
  assert.ok(found, `the ${kind} ${name} renders`);
  return found;
}

test("with external-gateway-suborg-routes on, the external Gateway admits HTTPRoute from shared-Gateway namespaces only", async () => {
  const base = await loadRepository("vps");
  const gateway = documentNamed(
    render(
      withFeatures(base, {
        ...externalGatewayFlags,
        "external-gateway-suborg-routes": true,
      }),
    ),
    "Gateway",
    "kore-gateway-external",
  );
  assert.match(
    gateway,
    /namespaces: \{from: Selector, selector: \{matchLabels: \{platform\.kore\.dev\/shared-gateway: "true"\}\}\}/,
  );
  assert.doesNotMatch(gateway, /namespaces: \{from: Same\}/);
});

test("with external-gateway-suborg-routes off, the external Gateway admits HTTPRoute only from its own namespace", async () => {
  const base = await loadRepository("vps");
  const gateway = documentNamed(
    render(
      withFeatures(base, {
        ...externalGatewayFlags,
        "external-gateway-suborg-routes": false,
      }),
    ),
    "Gateway",
    "kore-gateway-external",
  );
  assert.match(gateway, /namespaces: \{from: Same\}/);
  assert.doesNotMatch(gateway, /namespaces: \{from: Selector/);
});
