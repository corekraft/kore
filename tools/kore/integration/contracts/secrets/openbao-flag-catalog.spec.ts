import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../../src/config/index.js";

const flag = "suborg-secret-store-openbao";

const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];

const request =
  "[Give each namespace a per-key scope on the platform-secrets store, before app secrets reach nonprod or prod](https://github.com/corekraft/kore/issues/6265), the request to Evidence and activation";

test.skip(`the flag ${flag} is a feature in infra/catalog/flags.yaml that requires openbao, suborg-secret-store and suborg-tenancy, once ${request} lands`, async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, flag);
  assert.ok(
    entry,
    `${flag} has no entry in infra/catalog/flags.yaml: add it with kind feature`,
  );
  assert.equal(entry.kind, "feature");
  assert.deepEqual([...(entry.requires ?? [])].sort(), [
    "openbao",
    "suborg-secret-store",
    "suborg-tenancy",
  ]);
});

test.skip(`the flag ${flag} is off in every overlay, where an absent key counts as off, once ${request} lands`, async () => {
  for (const name of overlays) {
    const { environment } = await loadRepository(name);
    assert.notEqual(
      environment.features?.[flag],
      true,
      `the ${name} overlay turns ${flag} on: set it to false`,
    );
  }
});
