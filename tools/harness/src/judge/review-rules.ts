import { MAX_RULE_LABELS, RULE_LABEL_LENGTH } from "../ledger/index.js";

export { RULE_LABEL_LENGTH };

function labelOf(finding: string): string | undefined {
  const rule = finding.split("|")[1];
  if (rule === undefined) {
    return undefined;
  }
  const slug = rule
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, RULE_LABEL_LENGTH)
    .replace(/-+$/, "");
  return slug === "" ? undefined : slug;
}

export function ruleLabels(findings: readonly string[]): string[] {
  const labels = findings.flatMap((f) => labelOf(f) ?? []);
  return [...new Set(labels)].slice(0, MAX_RULE_LABELS);
}
