import { EVIDENCE_RULES, type EvidenceOrigin } from "./schema-evidence.js";
import { HOST_RULES } from "./schema-host.js";
import { PROOF_RULES, type ProofOrigin } from "./schema-proof.js";
import { ROLE_CHECK_RULES, type RoleCheckOrigin } from "./schema-role-check.js";
import { ROLLOUT_RULES, type RolloutOrigin } from "./schema-rollout.js";
import { SANDBOX_RULES, type SandboxOrigin } from "./schema-sandbox.js";
import { UPSTREAM_RULES } from "./schema-upstream.js";
import {
  WORKTREE_PRUNED_RULES,
  type WorktreePrunedOrigin,
} from "./schema-worktree-pruned.js";

export type {
  EvidenceOrigin,
  RolloutOrigin,
  SandboxOrigin,
  WorktreePrunedOrigin,
};

export type PayloadOrigin = EvidenceOrigin &
  ProofOrigin &
  RoleCheckOrigin &
  SandboxOrigin;

export const PAYLOAD_RULES = [
  ...HOST_RULES,
  ...SANDBOX_RULES,
  ...ROLLOUT_RULES,
  ...EVIDENCE_RULES,
  ...WORKTREE_PRUNED_RULES,
  ...UPSTREAM_RULES,
  ...PROOF_RULES,
  ...ROLE_CHECK_RULES,
];
