import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { render } from "./gateway-service-support.js";
import { named } from "./suborg-render-support.js";

const externalFlags = [
  "platform-shared-gateway",
  "service-listener-sets",
  "external-gateway",
];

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

function meshPolicy(output: string, name: string): string | undefined {
  return output
    .split(/^---$/m)
    .find((document) =>
      document.includes(`name: ${name}, namespace: kore-system`),
    );
}

function externalOn(
  repository: Repository,
  features: Record<string, boolean> = {},
): Repository {
  return withFeatures(repository, {
    ...Object.fromEntries(externalFlags.map((flag) => [flag, true])),
    ...features,
  });
}

test("on local, with agentgateway enrollment on and no node port, the external Gateway joins the ambient mesh through its infrastructure labels before its class", async () => {
  const base = await loadRepository("local");
  const output = render(
    externalOn(base, {
      "ingress-agentgateway": true,
      "agentgateway-mesh-enrollment": true,
    }),
  );
  const gateway = named(output, "Gateway", "kore-gateway-external");
  assert.ok(gateway, "the external Gateway renders");
  assert.match(
    gateway,
    /infrastructure:\n    labels: \{istio\.io\/dataplane-mode: ambient\}\n  gatewayClassName/,
  );
});

test("on vps, with agentgateway enrollment on, the external Gateway's infrastructure labels sit beside its AgentgatewayParameters reference", async () => {
  const base = await loadRepository("vps");
  const output = render(
    externalOn(base, {
      "ingress-agentgateway": true,
      "agentgateway-mesh-enrollment": true,
    }),
  );
  const gateway = named(output, "Gateway", "kore-gateway-external");
  assert.ok(gateway, "the external Gateway renders");
  assert.match(
    gateway,
    /labels: \{istio\.io\/dataplane-mode: ambient\}\n    parametersRef: \{group: agentgateway\.dev/,
  );
});

test("on local, with agentgateway enrollment off, the external Gateway carries no infrastructure block and no ambient label", async () => {
  const base = await loadRepository("local");
  const output = render(
    externalOn(base, {
      "ingress-agentgateway": true,
      "agentgateway-mesh-enrollment": false,
    }),
  );
  const gateway = named(output, "Gateway", "kore-gateway-external");
  assert.ok(gateway, "the external Gateway renders");
  assert.doesNotMatch(gateway, /infrastructure|dataplane-mode/);
});

test("with agentgateway enrollment on, the external listener is permissive on its HTTP port and on 443", async () => {
  const base = await loadRepository("local");
  const output = render(
    externalOn(base, {
      "ingress-agentgateway": true,
      "agentgateway-mesh-enrollment": true,
    }),
  );
  const listener = meshPolicy(output, "kore-gateway-external-listener");
  assert.ok(listener, "the external listener's mTLS policy renders");
  assert.match(listener, /^    "80": \{mode: PERMISSIVE\}$/m);
  assert.match(listener, /^    "443": \{mode: PERMISSIVE\}$/m);
});

test("on vps, with agentgateway enrollment off, the external allow policy admits ports 80 and 443 and sets no listener mTLS", async () => {
  const base = await loadRepository("vps");
  const output = render(externalOn(base));
  const allow = meshPolicy(output, "gateway-external-allow");
  assert.ok(allow, "the external allow policy renders");
  assert.match(allow, /ports: \["80", "443"\]/);
  assert.match(allow, /gateway-name: kore-gateway-external$/m);
  assert.equal(meshPolicy(output, "kore-gateway-external-listener"), undefined);
});

test("with external-gateway turned off again, no external mesh policy renders", async () => {
  const base = await loadRepository("vps");
  const output = render(withFeatures(base, { "external-gateway": false }));
  assert.equal(meshPolicy(output, "gateway-external-allow"), undefined);
  assert.equal(meshPolicy(output, "kore-gateway-external-listener"), undefined);
});
