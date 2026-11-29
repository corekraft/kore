// `products check`: the audit that every open issue carries exactly one product-<slug>
// label (plan 18 Step 4, ADR 0193, #2284). It reads the products table, the exempt list
// and the open issues, and reports each finding. It runs in audit mode: findings are
// printed and the run exits 0. Only a refused table or a failed gh read exits 1. It is
// read-only: the one gh call is a list, and no label changes.

import { join } from "node:path";
import {
  auditProductLabels,
  parseExemptTable,
  parseProductTable,
  readOpenIssues,
  type AuditReport,
} from "../products/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { checkHelp } from "./products-check-help.js";
import { guardRefusals, repoOf } from "./products-support.js";

const CONTEXT_MAP = "docs/domains/context-map.md";
const WHY =
  "the check reads a repository's open issues, and a repository is named explicitly, never by default.";

/** `<count> <noun>`, with the noun plural unless the count is one. */
function counted(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** The text report: one line per finding, then the summary line that says audit mode does not fail. */
function linesOf(report: AuditReport): string[] {
  return [
    ...report.findings.map(
      (finding) => `#${finding.number}: ${finding.message}`,
    ),
    `audit: ${counted(report.checked, "open issue")} checked, ${report.exempt} exempt, ${counted(report.findings.length, "finding")}. Audit mode reports findings and does not fail.`,
  ];
}

/** Reads the table, the exempt list and the open issues, audits them, and prints the report. */
async function runCheck(context: CommandContext): Promise<number> {
  const { deps, json, options } = context;
  const repo = repoOf(options, WHY);
  const root = await deps.root();
  const text = await deps.fs.readFile(join(root, CONTEXT_MAP));
  const rows = parseProductTable(text);
  const exempt = parseExemptTable(text);
  const openIssues = await readOpenIssues(
    deps.runner,
    root,
    repo,
    "products check",
  );
  const report = auditProductLabels({ rows, exempt, openIssues });
  if (json) {
    deps.stdout(
      `${JSON.stringify({
        repo,
        mode: "audit",
        checked: report.checked,
        exempt: report.exempt,
        findings: report.findings,
      })}\n`,
    );
  } else {
    for (const line of linesOf(report)) {
      deps.stdout(`${line}\n`);
    }
  }
  return 0;
}

/** The check command: `products check`, read-only, audit mode. */
export const checkCommand: Command = {
  summary:
    "audit that every open issue carries exactly one product-<slug> label the products table lists; reports findings and exits 0 (audit mode)",
  options: { repo: "string" },
  help: checkHelp,
  run: (context) => guardRefusals(context, runCheck),
};
