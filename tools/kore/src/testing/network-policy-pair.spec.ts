import assert from "node:assert/strict";
import { test } from "vitest";
import { pairEnforces } from "./network-policy-pair.js";
import type { Connection } from "./network-policy-pair.js";

const enforces = (
  baseline: Connection,
  denied: Connection,
  allowed: Connection,
) => pairEnforces({ baseline, denied, allowed });

test("a pair enforces only when the baseline connects, the denied client is blocked and the allowed client connects", () => {
  assert.equal(enforces("connected", "blocked", "connected"), true);
  assert.equal(enforces("connected", "connected", "connected"), false);
  assert.equal(enforces("connected", "blocked", "blocked"), false);
  assert.equal(enforces("blocked", "blocked", "connected"), false);
  assert.equal(enforces("error", "blocked", "connected"), false);
});
