// The product label check: every open issue carries exactly one product-<slug> label
// that the products table lists, and product-none only where the table's none row gives
// its reason (ADR 0193, #2284). Pure: given the table, the exempt list and the open
// issues, it returns the findings. It reads no file and makes no gh call, so the audit
// reports and never changes a label.

import type { ExemptRow } from "./exempt.js";
import type { OpenIssue } from "./plan.js";
import type { ProductRow } from "./table.js";

const PRODUCT = "product-";
const NONE = "none";
const SPEC = "spec";
const CONCEPT = "concept";

/** One open issue the audit reports, with the message that says how to fix it. */
export interface AuditFinding {
  number: number;
  message: string;
}

export interface AuditInput {
  rows: readonly ProductRow[];
  exempt: readonly ExemptRow[];
  openIssues: readonly OpenIssue[];
}

export interface AuditReport {
  /** The open issues read, exempt ones included. */
  checked: number;
  /** The open issues the check does not report: a spec, a concept, or a listed exempt issue. */
  exempt: number;
  /** One per problem, in issue-number order. */
  findings: AuditFinding[];
}

/** A spec, a concept rollup, or an issue the exempt list names: none of them is checked. */
function isExempt(issue: OpenIssue, listed: ReadonlySet<number>): boolean {
  return (
    issue.labels.includes(SPEC) ||
    issue.labels.includes(CONCEPT) ||
    listed.has(issue.number)
  );
}

/** The one problem an issue's product labels show, or undefined when it carries exactly one product label the table lists. */
function productProblem(
  issue: OpenIssue,
  rows: readonly ProductRow[],
  reasoned: ReadonlySet<number>,
): string | undefined {
  const labels = issue.labels.filter((label) => label.startsWith(PRODUCT));
  if (labels.length === 0) {
    return "no product label; give it exactly one product-<slug> label from the products table";
  }
  if (labels.length > 1) {
    return `carries ${labels.length} product labels (${labels.join(", ")}); keep exactly one`;
  }
  const label = labels[0] ?? "";
  const slug = label.slice(PRODUCT.length);
  if (!rows.some((row) => row.slug === slug)) {
    return `${label} names no product in the products table; use a slug from the table`;
  }
  if (slug === NONE && !reasoned.has(issue.number)) {
    return "product-none without a reason; list it in the none row of the products table, or give it a product";
  }
  return undefined;
}

/** Audits every open issue against the table and the exempt list, and each exempt row against the open issues. */
export function auditProductLabels(input: AuditInput): AuditReport {
  const listed = new Set(input.exempt.map((row) => row.number));
  const open = new Set(input.openIssues.map((issue) => issue.number));
  const reasoned = new Set(
    input.rows.find((row) => row.slug === NONE)?.items ?? [],
  );
  const findings: AuditFinding[] = [];
  let exempt = 0;
  for (const issue of input.openIssues) {
    if (isExempt(issue, listed)) {
      exempt += 1;
      continue;
    }
    const message = productProblem(issue, input.rows, reasoned);
    if (message !== undefined) {
      findings.push({ number: issue.number, message });
    }
  }
  for (const row of input.exempt) {
    if (!open.has(row.number)) {
      findings.push({
        number: row.number,
        message: `exempt list names #${row.number}, which is not an open issue; remove its row from the exempt list`,
      });
    }
  }
  findings.sort((a, b) => a.number - b.number);
  return { checked: input.openIssues.length, exempt, findings };
}
