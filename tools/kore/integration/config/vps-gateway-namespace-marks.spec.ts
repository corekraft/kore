import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

const flag = "gateway-namespace-marks";

test("gateway-namespace-marks is on in vps after its live run on kore-vps, off in managed-example, and absent from local, which the manifest does not apply it to", async () => {
  const expected = { vps: true, "managed-example": false, local: undefined };
  for (const [name, value] of Object.entries(expected)) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.[flag], value, name);
  }
});

test("gateway-namespace-marks is on in the nonprod overlay, so its platform up marks the Gateway namespace, and off in the prod overlay, so its platform up leaves that namespace unmarked", async () => {
  const expected = { nonprod: true, prod: false };
  for (const [name, value] of Object.entries(expected)) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.[flag], value, name);
  }
});
