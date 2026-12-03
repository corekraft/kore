import { capabilityGlossaryCheck } from "./capability-glossary-check.js";
import type { TreeDeps } from "./findings.js";
import {
  readDomainDocuments,
  type DomainDocuments,
} from "./domain-documents.js";
import { readGlossaries, type Glossary } from "./domain-glossaries.js";
import { ownershipCheck } from "./ownership-check.js";
import type { Finding } from "./markdown.js";

export interface DomainInput {
  documents: DomainDocuments;
  files: readonly string[];
  glossaries: readonly Glossary[];
}

export interface DomainReport {
  findings: Finding[];
  warnings: Finding[];
  details: Finding[];
}

export interface DomainWarnings {
  warnings: Finding[];
  details: Finding[];
}

export type DomainCheck = (input: DomainInput) => DomainReport;

const DOMAIN_CHECKS: readonly DomainCheck[] = [
  ownershipCheck,
  capabilityGlossaryCheck,
];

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

export function domainFindings(deps: TreeDeps): Finding[] {
  return domainReport(deps).findings;
}

export function domainWarnings(deps: TreeDeps): DomainWarnings {
  const { warnings, details } = domainReport(deps);
  return { warnings, details };
}
