// The judge-evidence checklist item's reads and records (ADR 0195, #2206): the change-evidence
// findings read onto the judge's report, and a ledger event for each would-refuse and for each
// would-pass with evidence missing, so the advisor can judge every one while the item is in audit.
import { judgeEvidence, MISSING_ITEM } from "../evidence/index.js";
import { JudgeError, type AuditFinding, type Report } from "../judge/index.js";
import type { Kind, Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";

const UNREADABLE_ITEM = "evidence-unreadable";
const IDEA = /^[\w.:/#@-]{1,128}$/;

/**
 * The report with its change-evidence findings, read for the head the verdict covers. A report that
 * stopped at its declaration is returned as it is. A failed read is a finding, never an error, so an
 * audit item cannot stop the judge.
 */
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
  let evidence: AuditFinding[];
  try {
    evidence = await judgeEvidence(context.deps.runner, {
      pr,
      repo,
      root,
      head,
    });
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    evidence = [
      {
        item: UNREADABLE_ITEM,
        file: "kore/evidence status",
        detail: error.message,
        fix: `check \`gh auth status\`, then rerun harness judge precheck ${pr}`,
      },
    ];
  }
  return { ...report, evidence };
}

/** Writes one event of the kind for the PR at its head, unless one with the same reasons is there. */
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

/**
 * The judge-evidence ledger events: one evidence.would-refuse naming every reason when the evidence
 * has a finding, and one evidence.would-pass-missing when the verdict passes with the evidence missing.
 * A rerun at the same head with the same reasons writes nothing more.
 */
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
  const reasons = [...new Set(evidence.map((f) => f.item))];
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
