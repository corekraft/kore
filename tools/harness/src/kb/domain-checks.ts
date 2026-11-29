// The domain checks kb-check runs over the domain documents. A check adds itself to DOMAIN_CHECKS and reports findings (kb-check counts them and fails --strict on them), warnings (audit lines it prints and never counts) and details (the per-item lines behind a warning, printed only on request), so the findings core never changes.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { capabilityGlossaryCheck } from "./capability-glossary-check.js";
import type { TreeDeps } from "./findings.js";
import {
  readDomainDocuments,
  type DomainDocuments,
} from "./domain-documents.js";
import { readGlossaries, type Glossary } from "./domain-glossaries.js";
import { ownershipCheck } from "./ownership-check.js";
import type { Finding } from "./markdown.js";

/** What a domain check reads: the parsed domain documents, each domain glossary, and the sorted tracked paths. */
export interface DomainInput {
  documents: DomainDocuments;
  files: readonly string[];
  glossaries: readonly Glossary[];
}

/** What one domain check reports: findings fail kb-check; warnings are audit lines that never change its exit status; details are the per-item lines behind a warning. */
export interface DomainReport {
  findings: Finding[];
  warnings: Finding[];
  details: Finding[];
}

/** The warnings of every domain check, with the details each one summarises. */
export interface DomainWarnings {
  warnings: Finding[];
  details: Finding[];
}

/** One domain check. */
export type DomainCheck = (input: DomainInput) => DomainReport;

/** The checks kb-check runs over the domain documents. */
const DOMAIN_CHECKS: readonly DomainCheck[] = [
  ownershipCheck,
  capabilityGlossaryCheck,
];

/** Every check's report over the tree; the documents are parsed only when a check runs. */
export function domainReport(
  deps: TreeDeps,
  checks: readonly DomainCheck[] = DOMAIN_CHECKS,
): DomainReport {
  const report: DomainReport = { findings: [], warnings: [], details: [] };
  if (checks.length === 0) {
    return report;
  }
  const input: DomainInput = {
    documents: readDomainDocuments(deps),
    files: [...deps.files()].sort(),
    glossaries: readGlossaries(deps),
  };
  for (const check of checks) {
    const result = check(input);
    report.findings.push(...result.findings);
    report.warnings.push(...result.warnings);
    report.details.push(...result.details);
  }
  return report;
}

/** The findings of every domain check, which kb-check counts and fails --strict on. */
export function domainFindings(deps: TreeDeps): Finding[] {
  return domainReport(deps).findings;
}

/** The warnings of every domain check and their details, which kb-check prints and never counts as a failure. */
export function domainWarnings(deps: TreeDeps): DomainWarnings {
  const { warnings, details } = domainReport(deps);
  return { warnings, details };
}
