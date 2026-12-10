import type { SendBackCategory } from "../ledger/index.js";

interface Check {
  result: string;
  detail?: string;
}

interface ChecklistItem extends Check {
  item: string;
  mode: string;
}

export interface PrecheckReport {
  pr: number;
  ok: boolean;
  declaration: { ok: boolean; reason?: string };
  checks?: Record<string, Check>;
  checklist?: ChecklistItem[];
  patternMismatch?: string;
  light?: boolean;
}

export interface SendBack {
  reason: string;
  category: SendBackCategory;
}

interface Failure {
  text: string;
  category: SendBackCategory;
}

const PREFIX = "The precheck failed: ";

const PROOF_CHECKS = new Set(["expandStep"]);

const NO_SEND_BACK_CHECKS: ReadonlySet<string> = new Set(["lightChallenge"]);

const detailOf = (check: Check): string =>
  check.detail === undefined ? "" : ` (${check.detail})`;

export function sendBackFor(report: PrecheckReport): SendBack | undefined {
  if (report.ok) {
    return undefined;
  }
  if (!report.declaration.ok) {
    return {
      reason: `${PREFIX}${report.declaration.reason ?? "no valid safety pattern is declared."}`,
      category: "declaration",
    };
  }
  const failures: Failure[] = Object.entries(report.checks ?? {})
    .filter(
      ([name, check]) =>
        check.result === "fail" && !NO_SEND_BACK_CHECKS.has(name),
    )
    .map(([name, check]) => {
      const category: SendBackCategory = PROOF_CHECKS.has(name)
        ? "missing-proof"
        : "failed-check";
      return { text: `${name}: fail${detailOf(check)}`, category };
    });
  const enforcedLiveRun = report.checklist?.find(
    (item) =>
      item.item === "live-run" &&
      item.mode === "enforce" &&
      item.result === "fail",
  );
  if (enforcedLiveRun !== undefined) {
    failures.push({
      text: `live run: fail${detailOf(enforcedLiveRun)}`,
      category: "missing-proof",
    });
  }
  if (report.patternMismatch !== undefined) {
    failures.push({
      text: `pattern mismatch: ${report.patternMismatch}`,
      category: "pattern-mismatch",
    });
  }
  const first = failures[0];
  return first === undefined
    ? undefined
    : {
        reason: `${PREFIX}${failures.map((f) => f.text).join("; ")}`,
        category: first.category,
      };
}
