import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  internalGateway,
  loadRepository,
  validateRepository,
  type Repository,
} from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";

const overlays = [
  { name: "local", issuer: "kore-local-ca" },
  { name: "vps", issuer: "kore-local-ca" },
  { name: "managed-example", issuer: "managed-cluster-issuer" },
];

async function declaredInternalPort(
  loaded: Repository,
  name: string,
): Promise<number> {
  const file = join(
    loaded.root,
    "infra/environments",
    name,
    "environment.yaml",
  );
  const declared = JSON.parse(await readFile(file, "utf8")) as {
    gateways?: { internal?: { port?: unknown } };
  };
  const port = declared.gateways?.internal?.port;
  if (typeof port !== "number") {
    throw new Error(
      `${file} declares no gateways.internal.port; add the port under gateways.internal`,
    );
  }
  return port;
}

for (const { name, issuer } of overlays) {
  test(`the ${name} overlay loads with no gateway key`, async () => {
    const { environment } = await loadRepository(name);
    assert.equal("gateway" in environment, false);
    assert.notEqual(environment.gateways?.internal, undefined);
  });

  test(`the ${name} overlay still answers kore-gateway in kore-system on the port its file declares for the internal Gateway`, async () => {
    const loaded = await loadRepository(name);
    assert.deepEqual(internalGateway(loaded.environment), {
      namespace: "kore-system",
      name: "kore-gateway",
      port: await declaredInternalPort(loaded, name),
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
    const port = await declaredInternalPort(loaded, name);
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
