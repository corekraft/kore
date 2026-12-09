import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, validateRepository } from "../../src/config/index.js";

const k3sGroups = ["helm.cattle.io", "k3s.cattle.io"];

test("the vps overlay declares the two k3s groups as provider-owned, each with a reason, and validates against the real catalog", async () => {
  const repository = await loadRepository("vps");
  const declared = repository.environment.providerOwnedCRDGroups ?? {};

  assert.deepEqual(Object.keys(declared).sort(), k3sGroups);
  for (const group of k3sGroups) {
    assert.match(declared[group] ?? "", /\S/, `${group} needs a reason`);
  }
  await validateRepository(repository);
});

test("managed-example declares no provider-owned groups, so the k3s host flag alone grants it none", async () => {
  const { environment } = await loadRepository("managed-example");

  assert.equal(environment.providerOwnedCRDGroups, undefined);
});

test("the local k3d overlay still declares the same two k3s groups and validates", async () => {
  const local = await loadRepository("local");

  assert.deepEqual(
    Object.keys(local.environment.providerOwnedCRDGroups ?? {}).sort(),
    k3sGroups,
  );
  await validateRepository(local);
});
