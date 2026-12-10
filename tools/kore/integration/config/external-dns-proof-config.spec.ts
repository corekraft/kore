import assert from "node:assert/strict";
import { test } from "vitest";
import {
  externalGatewaySuborgRoutesErrors,
  loadRepository,
} from "../../src/config/index.js";
import { throwawayEnvironment } from "../../src/platform/index.js";

test("the environment that the external-dns proof makes from local is not refused by the external-gateway-suborg-routes check, so the proof can turn on external-gateway and service-listener-sets", async () => {
  const { environment } = await loadRepository("local");
  assert.deepEqual(
    externalGatewaySuborgRoutesErrors(throwawayEnvironment(environment)),
    [],
  );
});
