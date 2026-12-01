import { EVIDENCE_RULES, type EvidenceOrigin } from "./schema-evidence.js";
import { HOST_RULES } from "./schema-host.js";
import { ROLLOUT_RULES, type RolloutOrigin } from "./schema-rollout.js";
import {
  WORKTREE_PRUNED_RULES,
  type WorktreePrunedOrigin,
} from "./schema-worktree-pruned.js";

export type { EvidenceOrigin, RolloutOrigin, WorktreePrunedOrigin };

/** The payload fields of the kinds that carry their own: host-sample's, platform.rolled-out's, the judge-evidence kinds' and worktree.pruned's. */
export const PAYLOAD_RULES = [
  ...HOST_RULES,
  ...ROLLOUT_RULES,
  ...EVIDENCE_RULES,
  ...WORKTREE_PRUNED_RULES,
];
