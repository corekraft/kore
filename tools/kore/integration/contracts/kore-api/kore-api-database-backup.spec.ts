import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../../src/config/index.js";
import {
  assertRefusedBeforeEnd,
  breaksRuleGate,
  keepsRuleGate,
  restoreStates,
  tenantSync,
  type RestoreState,
  type SyncGate,
} from "./kore-api-database-backup-support.js";

const restoresNotEnded = restoreStates.filter((restore) => restore !== "ended");

const realGateModule =
  "../../../src/cluster/kore-api-database-restore-gate.js";

function exportsTenantSyncGate(
  candidate: unknown,
): candidate is { tenantSyncGate: SyncGate } {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    "tenantSyncGate" in candidate &&
    typeof candidate.tenantSyncGate === "function"
  );
}

test("the rule model fails against a gate that starts a tenant sync while the Kore API database restore runs", () => {
  assert.throws(
    () => assertRefusedBeforeEnd(breaksRuleGate, "running"),
    /restore is running/,
  );
});

test.each(restoresNotEnded)(
  "the rule model refuses a tenant sync while the Kore API database restore is %s, and the refusal names the restore",
  (restore: RestoreState) => {
    assertRefusedBeforeEnd(keepsRuleGate, restore);
  },
);

test("the rule model starts a tenant sync once the Kore API database restore ended", () => {
  const decision = keepsRuleGate("ended", tenantSync);
  assert.equal(decision.started, true);
});

test.skip("Back up the Kore API database off host and test its restore before a tenant syncs (https://github.com/corekraft/kore/issues/5235). The real gate in tools/kore/src/cluster/kore-api-database-restore-gate.ts refuses a tenant sync while the Kore API database restore is not started, running or failed. Un-skipped by the build ticket 6686 (https://github.com/corekraft/kore/issues/6686) behind the flag kore-api-restore-gate.", async () => {
  const loaded: unknown = await import(realGateModule);
  assert.ok(
    exportsTenantSyncGate(loaded),
    "the real gate module exports tenantSyncGate, a function that takes a restore state and a sync request",
  );
  for (const restore of restoresNotEnded) {
    assertRefusedBeforeEnd(loaded.tenantSyncGate, restore);
  }
});

test("reads database-backups as false in every overlay", async () => {
  for (const name of ["local", "vps", "nonprod", "prod", "managed-example"]) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.["database-backups"],
      false,
      name,
    );
  }
});
