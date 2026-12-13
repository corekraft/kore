import assert from "node:assert/strict";
import { test } from "vitest";
import {
  loadRepository,
  requiredFlags,
  validateRepository,
} from "../../src/config/index.js";
import type { Repository } from "../../src/config/index.js";

const staticListenerFlag = "external-gateway-static-listener";

async function withFeatures(
  name: string,
  features: Record<string, boolean>,
): Promise<Repository> {
  const base = await loadRepository(name);
  return {
    ...base,
    environment: { ...base.environment, features: { ...features } },
  };
}

async function rejectionOf(repository: Repository): Promise<string> {
  return validateRepository(repository).then(
    () => "",
    (error: unknown) =>
      error instanceof Error ? error.message : String(error),
  );
}

test("keycloak-public-route waits on external-gateway-static-listener as well as its two existing prerequisites", async () => {
  const { flags } = await loadRepository("nonprod");
  assert.deepEqual(requiredFlags(flags, "keycloak-public-route"), [
    "golden-path-signin",
    "platform-shared-gateway",
    staticListenerFlag,
  ]);
});

test("the nonprod overlay refuses keycloak-public-route while external-gateway-static-listener is off, naming both flags", async () => {
  const { environment } = await loadRepository("nonprod");
  const message = await rejectionOf(
    await withFeatures("nonprod", {
      ...environment.features,
      "golden-path-signin": true,
      "platform-shared-gateway": true,
      "keycloak-public-route": true,
      [staticListenerFlag]: false,
    }),
  );
  assert.ok(
    message.includes(
      'flag keycloak-public-route is on in the nonprod overlay but requires external-gateway-static-listener, which is off there; set "external-gateway-static-listener": true in the nonprod overlay, or turn keycloak-public-route off',
    ),
    message,
  );
});
