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
      "external-gateway": true,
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

test("external-gateway-static-listener is refused on while external-gateway is off, naming external-gateway and the fix", async () => {
  const { environment } = await loadRepository("local");
  const allOff = Object.fromEntries(
    Object.keys(environment.features ?? {}).map((name) => [name, false]),
  );
  const message = await rejectionOf(
    await withFeatures("local", {
      ...allOff,
      "platform-shared-gateway": true,
      "golden-path-signin": true,
      "external-gateway-static-listener": true,
    }),
  );
  assert.ok(
    message.includes(
      'flag external-gateway-static-listener is on in the local overlay but requires external-gateway, which is off there; set "external-gateway": true in the local overlay, or turn external-gateway-static-listener off',
    ),
    message,
  );
});

test("external-gateway on with service-listener-sets off is not refused for a prerequisite, since it names none", async () => {
  const { environment } = await loadRepository("local");
  const allOff = Object.fromEntries(
    Object.keys(environment.features ?? {}).map((name) => [name, false]),
  );
  const message = await rejectionOf(
    await withFeatures("local", { ...allOff, "external-gateway": true }),
  );
  assert.doesNotMatch(message, /flag external-gateway is on/);
});
