import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import { externalGatewayListenerSetsErrors } from "../../src/config/gateways-listener-sets.js";
import { throwawayEnvironment } from "../../src/platform/external-dns-proof.live.js";

test("the environment that the external-dns proof makes from local passes the Gateway config check, so the proof can turn on external-gateway and service-listener-sets", async () => {
  const { environment } = await loadRepository("local");
  assert.deepEqual(
    externalGatewayListenerSetsErrors(throwawayEnvironment(environment)),
    [],
  );
});
