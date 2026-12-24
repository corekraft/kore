import { existsSync } from "node:fs";
import { join } from "node:path";

export const RULE_FILE = "tools/image-secret-scan/rules.yaml";

export function secretRuleFile(
  root: string,
  exists: (path: string) => boolean = existsSync,
): string {
  const rules = join(root, RULE_FILE);
  if (!exists(rules)) {
    throw new Error(
      `The secret scan has no rule file at ${rules}, so nothing is scanned. Restore it with git checkout -- ${RULE_FILE}, then rerun the scan.`,
    );
  }
  return rules;
}
