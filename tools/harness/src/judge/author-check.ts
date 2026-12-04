import type { SendBackCategory } from "../ledger/index.js";
import type { AuditFinding, ItemVerdict } from "./checks.js";
import type { Report } from "./precheck.js";

export type AuthorCategory = Extract<
  SendBackCategory,
  | "declaration"
  | "pattern-mismatch"
  | "failed-check"
  | "missing-proof"
  | "rule-break"
>;

export interface AuthorFailure {
  category: AuthorCategory;
  item: string;
  detail?: string;
}

export interface AuthorCheck {
  pr: number;
  ok: boolean;
  failures: AuthorFailure[];
  pending: string[];
  audits?: AuditFinding[];
}

const CATEGORY: Partial<Record<string, AuthorCategory>> = {
  "pattern-match": "pattern-mismatch",
  "expand-step": "missing-proof",
  "guardrail-activation": "rule-break",
};

const OWNERS_STEP = "charter-review";

const categoryOf = (item: string): AuthorCategory =>
  CATEGORY[item] ?? "failed-check";

const PENDING = new Set<ItemVerdict["result"]>([
  "pending",
  "missing",
  "unverified",
]);

export function authorCheck(
  report: Pick<Report, "pr" | "declaration" | "checklist" | "audits">,
): AuthorCheck {
  if (!report.declaration.ok) {
    const detail = report.declaration.reason;
    return {
      pr: report.pr,
      ok: false,
      failures: [
        {
          category: "declaration",
          item: "declaration",
          ...(detail === undefined ? {} : { detail }),
        },
      ],
      pending: [],
    };
  }
  const enforced = (report.checklist ?? []).filter((i) => i.mode === "enforce");
  const failures = enforced
    .filter((i) => i.result === "fail" && i.item !== OWNERS_STEP)
    .map((i) => ({
      category: categoryOf(i.item),
      item: i.item,
      ...(i.detail === undefined ? {} : { detail: i.detail }),
    }));
  const waiting = enforced
    .filter((i) => PENDING.has(i.result) && i.item !== OWNERS_STEP)
    .map((i) => i.item);
  const held = enforced
    .filter((i) => i.item === OWNERS_STEP && i.result !== "pass")
    .map((i) => `${i.item} (${i.detail ?? ""})`);
  return {
    pr: report.pr,
    ok: failures.length === 0,
    failures,
    pending: [...waiting, ...held],
    ...(report.audits === undefined ? {} : { audits: report.audits }),
  };
}
