import type { FlowReport } from "../flow/index.js";

export function evidenceAuditLine(a: FlowReport["evidenceAudit"]): string {
  const refusals =
    a.wouldRefuse === 0
      ? "no would-refuse in this range"
      : `${a.falseRefusals} of ${a.wouldRefuse} would-refuses (${a.realRefusals} real, ${a.unjudged} unjudged)`;
  return `Evidence false refusals: ${refusals}; would-pass with evidence missing: ${a.wouldPassMissing}`;
}
