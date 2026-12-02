import { GuardrailError, type Mode } from "./inventory.js";

export const MIN_WARNINGS = 5;

export type Classification =
  "insufficient-evidence" | "promotable" | "not-promotable";

export function classifyAudit(
  warnings: number,
  heeded: number,
): Classification {
  if (warnings < MIN_WARNINGS) {
    return "insufficient-evidence";
  }
  return heeded === warnings ? "promotable" : "not-promotable";
}

export interface Evidence {
  fired: number;
  heeded: number | null;
  overridden: number | null;
  falsePositives: number;
  classification: Classification | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const count = (value: unknown): number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : 0;

function auditRows(report: unknown): Record<string, unknown>[] | undefined {
  const rules = isRecord(report) ? report["rules"] : undefined;
  const rows = isRecord(rules) ? rules["audit"] : undefined;
  return Array.isArray(rows) ? rows.filter(isRecord) : undefined;
}

export function requestEvidence(
  report: unknown,
  rule: string,
  from: Mode,
  falsePositives: number,
): Evidence {
  const rows = auditRows(report);
  const guards = isRecord(report) ? report["guards"] : undefined;
  if (rows === undefined && !isRecord(guards)) {
    throw new GuardrailError(
      "The scan report is not a retro-scan report (no rules.audit or guards). Pass the JSON `harness hook retro-scan --strict` printed.",
    );
  }
  if (from === "enforce") {
    const seen = isRecord(guards) ? guards[rule] : undefined;
    return {
      fired: isRecord(seen) ? count(seen["blocks"]) : 0,
      heeded: null,
      overridden: null,
      falsePositives,
      classification: null,
    };
  }
  const row = rows?.find((r) => r["rule"] === rule);
  if (row === undefined) {
    throw new GuardrailError(
      `The scan report has no audit row for "${rule}", so there is no evidence to present. Run \`harness hook retro-scan --strict\` with the rule in audit mode, then pass its output with --scan.`,
    );
  }
  const fired = count(row["warnings"]);
  const heeded = count(row["heeded"]);
  return {
    fired,
    heeded,
    overridden: count(row["overridden"]),
    falsePositives,
    classification: classifyAudit(fired, heeded),
  };
}
