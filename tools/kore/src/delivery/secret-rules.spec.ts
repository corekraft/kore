import { expect, test } from "vitest";
import { secretRuleFile } from "./secret-rules.js";

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
}

test("each secret scan uses the same rules: the scans read the rule file of the repository root", () => {
  expect(secretRuleFile("/repo", () => true)).toBe(
    "/repo/tools/image-secret-scan/rules.yaml",
  );
});

test("a repository with no rule file refuses to scan, naming the path and the fix", () => {
  expect(messageOf(() => secretRuleFile("/repo", () => false))).toBe(
    "The secret scan has no rule file at /repo/tools/image-secret-scan/rules.yaml, so nothing is scanned. Restore it with git checkout -- tools/image-secret-scan/rules.yaml, then rerun the scan.",
  );
});
