import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import { rejectionOf, withFeatures } from "./flag-manifest-support.js";

test("gateway-namespace-marks applies to vps, managed-example, nonprod and prod, so the gateway namespace of nonprod can carry its label", async () => {
  const { flags } = await loadRepository("vps");
  assert.deepEqual(flagEntry(flags, "gateway-namespace-marks")?.applies, [
    "vps",
    "managed-example",
    "nonprod",
    "prod",
  ]);
});

test("a nonprod overlay that sets gateway-namespace-marks false passes validation", async () => {
  const base = await loadRepository("nonprod");
  const message = await rejectionOf(
    await withFeatures("nonprod", {
      ...base.environment.features,
      "gateway-namespace-marks": false,
    }),
  );
  assert.equal(message, "");
});

test("the nonprod overlay sets gateway-namespace-marks on and the prod overlay sets it off, and each passes validation", async () => {
  const expected = { nonprod: true, prod: false };
  for (const [name, value] of Object.entries(expected)) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.["gateway-namespace-marks"],
      value,
      name,
    );
    assert.equal(await rejectionOf(repository), "", name);
  }
});
