// The evidence domain: the Run part of a pull request's Evidence section, written from a local run at its head (ADR 0195).
export { reachesCluster, CLUSTER_TOOLS } from "./cluster.js";
export { runCommands } from "./checkout.js";
export {
  BODY_LIMIT,
  writeEvidence,
  type EvidenceInput,
  type EvidenceResult,
} from "./write.js";
export { type Run } from "./section.js";
export {
  evidenceAudits,
  MISSING_ITEM,
  type EvidenceAuditInput,
} from "./audit.js";
export { judgeEvidence, type JudgeEvidenceInput } from "./judge-evidence.js";
export {
  evidenceLinkOf,
  evidenceStatusOf,
  type EvidenceLink,
  type EvidenceStatusRead,
  type MergedEvidenceInput,
} from "./digest-link.js";
