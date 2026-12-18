import assert from "node:assert/strict";
import { test } from "vitest";
import {
  internalGateway,
  loadRepository,
  validateRepository,
  type Repository,
} from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";

const overlays = [
  { name: "local", port: 8443, issuer: "kore-local-ca" },
  { name: "vps", port: 443, issuer: "kore-local-ca" },
  { name: "managed-example", port: 443, issuer: "managed-cluster-issuer" },
];

for (const { name, port, issuer } of overlays) {
  test(`the ${name} overlay loads with no gateway key`, async () => {
    const { environment } = await loadRepository(name);
    assert.equal("gateway" in environment, false);
    assert.notEqual(environment.gateways?.internal, undefined);
  });

  test(`the ${name} overlay still answers kore-gateway in kore-system on port ${port} for the internal Gateway`, async () => {
    const { environment } = await loadRepository(name);
    assert.deepEqual(internalGateway(environment), {
      namespace: "kore-system",
      name: "kore-gateway",
      port,
      issuer,
    });
  });

  test(`the ${name} overlay passes the repository validation`, async () => {
    const repository = await loadRepository(name);
    await assert.doesNotReject(validateRepository(repository));
  });

  test(`the ${name} overlay renders the same internal Gateway arguments with service-listener-sets on`, async () => {
    const loaded = await loadRepository(name);
    const listenerSets: Repository = {
      ...loaded,
      environment: {
        ...loaded.environment,
        features: {
          ...loaded.environment.features,
          "service-listener-sets": true,
        },
      },
    };
    const component = loaded.catalog.components.find(
      (candidate) => candidate.name === "kore-platform-apis",
    );
    assert.ok(component, "the catalog names kore-platform-apis");
    const gatewayArgs = helmTemplateArgs(listenerSets, component).filter(
      (arg) => arg.startsWith("internalGateway."),
    );
    assert.deepEqual(gatewayArgs, [
      "internalGateway.name=kore-gateway",
      "internalGateway.namespace=kore-system",
      `internalGateway.port=${port}`,
      `internalGateway.issuer=${issuer}`,
    ]);
  });
}
