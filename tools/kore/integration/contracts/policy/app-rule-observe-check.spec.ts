import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../../src/config/index.js";

const flag = "app-rule-observe-check";

const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];

const request =
  "[Capability request: build the observe check for an app's own admission rule in the app's pipeline](https://github.com/corekraft/kore/issues/6755)";

test.skip(`the flag app-rule-observe-check is in infra/catalog/flags.yaml, once ${request} lands`, async () => {
  const { flags } = await loadRepository("local");
  assert.ok(
    flagEntry(flags, flag),
    `${flag} has no entry in infra/catalog/flags.yaml: add it to the flag catalog`,
  );
});

test.skip(`the flag app-rule-observe-check is off in every overlay, where an absent key counts as off, once ${request} lands`, async () => {
  for (const name of overlays) {
    const { environment } = await loadRepository(name);
    assert.notEqual(
      environment.features?.[flag],
      true,
      `the ${name} overlay turns ${flag} on: set it to false`,
    );
  }
});
