import assert from "node:assert/strict";
import { test } from "vitest";
import { pairEnforces } from "./network-policy-pair.js";
import type { PairObservation } from "./network-policy-pair.js";

const observed = (
  baseline: PairObservation["baseline"],
  denied: PairObservation["denied"],
  allowed: PairObservation["allowed"],
): PairObservation => ({ baseline, denied, allowed });

test("a pair enforces only when the denied client is blocked and the allowed client connects", () => {
  assert.equal(
    pairEnforces(observed("connected", "blocked", "connected")),
    true,
  );
  assert.equal(
    pairEnforces(observed("connected", "connected", "connected")),
    false,
  );
  assert.equal(
    pairEnforces(observed("connected", "blocked", "blocked")),
    false,
  );
});

test("a pair does not enforce when the baseline cannot connect, even if the policy checks read as enforced", () => {
  assert.equal(
    pairEnforces(observed("blocked", "blocked", "connected")),
    false,
  );
  assert.equal(pairEnforces(observed("error", "blocked", "connected")), false);
});
