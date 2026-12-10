import { EVIDENCE_RULES, type EvidenceOrigin } from "./schema-evidence.js";
import { HOST_RULES } from "./schema-host.js";
import { ROLLOUT_RULES, type RolloutOrigin } from "./schema-rollout.js";
import { UPSTREAM_RULES } from "./schema-upstream.js";
import {
  WORKTREE_PRUNED_RULES,
  type WorktreePrunedOrigin,
} from "./schema-worktree-pruned.js";

export type { EvidenceOrigin, RolloutOrigin, WorktreePrunedOrigin };

export const PAYLOAD_RULES = [
  ...HOST_RULES,
  ...ROLLOUT_RULES,
  ...EVIDENCE_RULES,
  ...WORKTREE_PRUNED_RULES,
  ...UPSTREAM_RULES,
];
