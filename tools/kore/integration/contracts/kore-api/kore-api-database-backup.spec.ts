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
} from "./kore-api-database-backup-support.js";

const restoresNotEnded = restoreStates.filter((restore) => restore !== "ended");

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

test("database-backups is false in every overlay, so the Kore API database backup stays off until a recorded live outcome", async () => {
  for (const name of ["local", "vps", "nonprod", "prod", "managed-example"]) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.["database-backups"],
      false,
      name,
    );
  }
});
