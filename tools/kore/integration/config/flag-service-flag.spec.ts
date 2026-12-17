import assert from "node:assert/strict";
import { test } from "vitest";
import {
  appliedFlags,
  flagEntry,
  loadRepository,
  requiredFlags,
} from "../../src/config/index.js";
import { rejectionOf, withFeatures } from "./flag-manifest-support.js";

const flag = "flag-service";
const environments = ["local", "vps", "managed-example", "nonprod", "prod"];

test("flag-service exists in the manifest, requires app-delivery and is off in local, nonprod and prod", async () => {
  const { flags } = await loadRepository("local");
  assert.equal(flagEntry(flags, flag)?.kind, "feature");
  assert.deepEqual(requiredFlags(flags, flag), ["app-delivery"]);
  for (const name of ["local", "nonprod", "prod"]) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.[flag], false, name);
  }
});

test("flag-service applies to every environment, so each one runs its own flag service", async () => {
  const { flags } = await loadRepository("local");
  assert.deepEqual(flagEntry(flags, flag)?.applies, environments);
  for (const name of environments) {
    assert.ok(appliedFlags(flags, name).includes(flag), name);
  }
});

test.each(environments)(
  "flag-service is off in the %s overlay, which lists it false",
  async (name) => {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.[flag], false, name);
  },
);

test("the manifest refuses flag-service on in the local overlay while app-delivery is off there, naming both flags", async () => {
  const { environment } = await loadRepository("local");
  const message = await rejectionOf(
    await withFeatures("local", { ...environment.features, [flag]: true }),
  );
  assert.ok(
    message.includes(
      "flag flag-service is on in the local overlay but requires app-delivery, which is off there",
    ),
    message,
  );
});
