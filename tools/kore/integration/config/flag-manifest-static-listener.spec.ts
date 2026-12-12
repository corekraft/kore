import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import { rejectionOf, withFeatures } from "./flag-manifest-support.js";

test("external-gateway-static-listener is refused on while golden-path-signin is off, naming sign-in and the fix", async () => {
  const { environment } = await loadRepository("local");
  const allOff = Object.fromEntries(
    Object.keys(environment.features ?? {}).map((name) => [name, false]),
  );
  const message = await rejectionOf(
    await withFeatures("local", {
      ...allOff,
      "platform-shared-gateway": true,
      "external-gateway-static-listener": true,
    }),
  );
  assert.ok(
    message.includes(
      'flag external-gateway-static-listener is on in the local overlay but requires golden-path-signin, which is off there; set "golden-path-signin": true in the local overlay, or turn external-gateway-static-listener off',
    ),
    message,
  );
});

test("external-gateway is refused on while neither of its prerequisites is on, naming both and the fix", async () => {
  const { environment } = await loadRepository("local");
  const allOff = Object.fromEntries(
    Object.keys(environment.features ?? {}).map((name) => [name, false]),
  );
  const message = await rejectionOf(
    await withFeatures("local", { ...allOff, "external-gateway": true }),
  );
  assert.ok(
    message.includes(
      'flag external-gateway is on in the local overlay but requires one of service-listener-sets or external-gateway-static-listener, and none is on there; set "service-listener-sets": true or "external-gateway-static-listener": true in the local overlay, or turn external-gateway off',
    ),
    message,
  );
});
