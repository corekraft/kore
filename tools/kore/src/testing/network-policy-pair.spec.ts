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

test("an enrolled pair also needs the third client refused, so a third client that gets an answer fails the pair", () => {
  const base = {
    baseline: "connected",
    denied: "blocked",
    allowed: "connected",
  } as const;
  assert.equal(pairEnforces({ ...base, stranger: "blocked" }), true);
  assert.equal(pairEnforces({ ...base, stranger: "connected" }), false);
  assert.equal(pairEnforces({ ...base, stranger: "error" }), false);
});

test("an enrolled pair does not enforce when the denied client connects after the identity rule, even if the third client is refused", () => {
  assert.equal(
    pairEnforces({
      baseline: "connected",
      denied: "connected",
      allowed: "connected",
      stranger: "blocked",
    }),
    false,
  );
});

test("the denied client measured under the deny policy alone does not change whether a pair enforces", () => {
  assert.equal(
    pairEnforces({
      baseline: "connected",
      deniedByPolicyAlone: "connected",
      denied: "blocked",
      allowed: "connected",
      stranger: "blocked",
    }),
    true,
  );
});
