import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../../src/config/index.js";

const flag = "backup-watcher-job-rule";

const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];

const request =
  "Capability request: declare the flag backup-watcher-job-rule in the flag catalog, off in every overlay (filed after the pull request for this step opens)";

test.skip(`the flag backup-watcher-job-rule is a feature in infra/catalog/flags.yaml that applies to local, vps, managed-example, nonprod and prod, once ${request} lands`, async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, flag);
  assert.ok(
    entry,
    `${flag} has no entry in infra/catalog/flags.yaml: add it with kind feature`,
  );
  assert.equal(entry.kind, "feature");
  assert.deepEqual([...entry.applies].sort(), [...overlays].sort());
});

test.skip(`the flag backup-watcher-job-rule is off in every overlay, where an absent key counts as off, once ${request} lands`, async () => {
  for (const name of overlays) {
    const { environment } = await loadRepository(name);
    assert.notEqual(
      environment.features?.[flag],
      true,
      `the ${name} overlay turns ${flag} on: set it to false`,
    );
  }
});
