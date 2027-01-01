import { describe, expect, it } from "vitest";
import { EVIDENCE_RULES } from "./schema-evidence.js";
import { HOST_RULES } from "./schema-host.js";
import { PAYLOAD_RULES } from "./schema-payload.js";
import { PROOF_RULES } from "./schema-proof.js";
import { ROLE_CHECK_RULES } from "./schema-role-check.js";
import { ROLLOUT_RULES } from "./schema-rollout.js";
import { SANDBOX_RULES } from "./schema-sandbox.js";
import { UPSTREAM_RULES } from "./schema-upstream.js";
import { WORKTREE_PRUNED_RULES } from "./schema-worktree-pruned.js";

describe("the payload rules", () => {
  it("are the host-sample rules, then the platform.rolled-out rules, then the judge-evidence rules, then the worktree.pruned rules, so each payload field is an allowed ledger field", () => {
    expect(PAYLOAD_RULES).toEqual([
      ...HOST_RULES,
      ...SANDBOX_RULES,
      ...ROLLOUT_RULES,
      ...EVIDENCE_RULES,
      ...WORKTREE_PRUNED_RULES,
      ...UPSTREAM_RULES,
      ...PROOF_RULES,
      ...ROLE_CHECK_RULES,
    ]);
    expect(PAYLOAD_RULES.map((rule) => rule.field)).toEqual([
      "load",
      "memory",
      "swap",
      "sessions",
      "platform",
      "sandbox",
      "suborg",
      "transcript",
      "telemetry",
      "environment",
      "tag",
      "chartLock",
      "imageLock",
      "charts",
      "head",
      "path",
      "branch",
      "sha",
      "gate",
      "flags",
      "proof",
      "roleFound",
      "act",
      "cause",
      "wouldRefuse",
    ]);
  });
});
