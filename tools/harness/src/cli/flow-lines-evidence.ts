// judge-evidence's two metrics in the human flow report (#2406): false refusals, judged by the
// advisor, and the would-pass-with-evidence-missing count.
import type { FlowReport } from "../flow/index.js";

/** One line: the false refusals among the would-refuses, then the would-pass-missing count. */
export function evidenceAuditLine(a: FlowReport["evidenceAudit"]): string {
  const refusals =
    a.wouldRefuse === 0
      ? "no would-refuse in this range"
      : `${a.falseRefusals} of ${a.wouldRefuse} would-refuses (${a.realRefusals} real, ${a.unjudged} unjudged)`;
  return `Evidence false refusals: ${refusals}; would-pass with evidence missing: ${a.wouldPassMissing}`;
}
