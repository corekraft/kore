import {
  EvidenceReadError,
  judgeEvidence,
  MISSING_ITEM,
} from "../evidence/index.js";
import { JudgeError, type AuditFinding, type Report } from "../judge/index.js";
import type { Kind, Ledger } from "../ledger/index.js";
import { verdictCarryOn } from "../queue/index.js";
import type { CommandContext } from "../runtime/index.js";
import { judgeEvidenceValidOn } from "./judge-evidence-valid-flag.js";

const UNREADABLE_ITEM = "evidence-unreadable";
const READ_FAILED_ITEM = "evidence-read-failed";
const IDEA = /^[\w.:/#@-]{1,128}$/;

export async function withEvidence(
  context: CommandContext,
  root: string,
  repo: string,
  report: Report,
): Promise<Report> {
  const { head, pr } = report;
  if (report.checks === undefined || head === undefined) {
    return report;
  }
  const valid = await judgeEvidenceValidOn(context);
  const carryOn = await verdictCarryOn(context.deps.fs, root);
  let evidence: AuditFinding[];
  try {
    evidence = await judgeEvidence(context.deps.runner, {
      pr,
      repo,
      root,
      head,
      ...(valid ? { valid } : {}),
      ...(carryOn ? { carryOn } : {}),
    });
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    evidence = [
      error instanceof EvidenceReadError
        ? {
            item: READ_FAILED_ITEM,
            file: "kore/evidence status",
            detail: error.message,
            fix: `check \`gh auth status\`, then rerun harness judge precheck ${pr}`,
          }
        : {
            item: UNREADABLE_ITEM,
            file: "kore/evidence status",
            detail: error.message,
            fix: `check \`gh auth status\`, then rerun harness judge precheck ${pr}`,
          },
    ];
  }
  return valid
    ? { ...report, evidence, evidenceReview: true }
    : { ...report, evidence };
}

async function recordOnce(
  context: CommandContext,
  ledger: Ledger,
  report: Report & { head: string },
  kind: Kind,
  label: string,
): Promise<void> {
  const { events } = await ledger.list({ kind });
  if (
    events.some(
      (e) =>
        e.number === report.pr && e.head === report.head && e.label === label,
    )
  ) {
    return;
  }
  const idea = report.idea;
  const event = await ledger.record({
    source: "github",
    kind,
    occurredAt: context.deps.clock.now().toISOString(),
    number: report.pr,
    head: report.head,
    label,
    ...(idea !== undefined && IDEA.test(idea) ? { idea } : {}),
  });
  if (!event.ok) {
    throw new JudgeError(
      `The precheck ran, but its ${kind} event was rejected: ${event.message} Fix the ledger, then rerun \`harness judge precheck ${report.pr}\`.`,
    );
  }
}

export async function recordEvidence(
  context: CommandContext,
  ledger: Ledger,
  report: Report,
): Promise<void> {
  const { head, evidence } = report;
  if (head === undefined || evidence === undefined || evidence.length === 0) {
    return;
  }
  const at = { ...report, head };
  const reasons = [
    ...new Set(
      evidence.map((f) => f.item).filter((item) => item !== READ_FAILED_ITEM),
    ),
  ];
  if (reasons.length === 0) {
    return;
  }
  await recordOnce(
    context,
    ledger,
    at,
    "evidence.would-refuse",
    reasons.join(","),
  );
  if (report.ok && reasons.includes(MISSING_ITEM)) {
    await recordOnce(
      context,
      ledger,
      at,
      "evidence.would-pass-missing",
      MISSING_ITEM,
    );
  }
}
