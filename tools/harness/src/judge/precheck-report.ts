import type {
  AuditFinding,
  Check,
  Checks,
  HostnameClaimReport,
  ItemVerdict,
} from "./checks.js";
import type { Friction } from "./declaration-audit.js";
import type { Pattern } from "./declaration.js";
import type { Hints } from "./hints.js";
import type { LightFields } from "./precheck-light.js";

export interface Report extends LightFields {
  pr: number;
  ok: boolean;
  head?: string;
  reviewers: string[];
  pattern: Pattern | undefined;
  idea: string | undefined;
  declaration: { ok: boolean; reason?: string };
  checks?: Checks;
  charter?: Check;
  releaseProof?: Check;
  liveRun?: Check;
  checklist?: ItemVerdict[];
  audited?: ItemVerdict[];
  hints?: Hints;
  patternMatches?: boolean;
  patternMismatch?: string;
  clusterFacing?: boolean;
  unverified?: string[];
  guardrailChanges?: string[];
  audits?: AuditFinding[];
  upstreamPass?: { file: string; rule: string };
  evidence?: AuditFinding[];
  evidenceReview?: true;
  hostnames?: HostnameClaimReport;
  friction?: Friction[];
}

export const invalidReport = (
  pr: number,
  reviewers: readonly string[],
  reason: string,
): Report => ({
  pr,
  ok: false,
  reviewers: [...reviewers],
  pattern: undefined,
  idea: undefined,
  declaration: { ok: false, reason },
});
