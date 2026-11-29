import { EVIDENCE_RULES, type EvidenceOrigin } from "./schema-evidence.js";
import { HOOK_TIME_RULES } from "./schema-hook-time.js";
import { HOST_RULES } from "./schema-host.js";
import { ROLLOUT_RULES, type RolloutOrigin } from "./schema-rollout.js";

export type { EvidenceOrigin, RolloutOrigin };

/** The payload fields of the kinds that carry their own: host-sample's, hook.time's, platform.rolled-out's and the judge-evidence kinds'. */
export const PAYLOAD_RULES = [
  ...HOST_RULES,
  ...HOOK_TIME_RULES,
  ...ROLLOUT_RULES,
  ...EVIDENCE_RULES,
];
