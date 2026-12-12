import assert from "node:assert/strict";
import { test } from "vitest";
import {
  flagEntry,
  loadRepository,
  validateRepository,
} from "../../src/config/index.js";

const flag = "openfga-service";
const environments = [
  "local",
  "vps",
  "managed-example",
  "nonprod",
  "prod",
] as const;

test("the openfga-service flag is cataloged as a feature flag that applies to every environment", async () => {
  const repository = await loadRepository("local");
  const entry = flagEntry(repository.flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(
    [...(entry?.applies ?? [])].sort(),
    [...environments].sort(),
  );
});

for (const environment of environments) {
  test(`the ${environment} overlay declares the openfga-service flag off, so the OpenFGA service is never installed`, async () => {
    const repository = await loadRepository(environment);
    await validateRepository(repository);
    assert.equal(repository.environment.features?.[flag], false);
  });
}
