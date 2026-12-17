import { failed, passed, type ItemResult } from "./bump-checklist-result.js";

export interface EvalResultPort {
  safetyPattern(): Promise<string>;
}

const bumpPatterns: readonly string[] = [
  "dark-launched",
  "feature-flagged",
  "expand-contract",
  "no-behaviour-change",
];

export async function checkSafetyPattern(
  evalResult: EvalResultPort,
): Promise<ItemResult> {
  const pattern = await evalResult.safetyPattern();
  if (bumpPatterns.includes(pattern)) {
    return passed("safety-pattern");
  }
  return failed(
    "safety-pattern",
    `the attested safety pattern is ${pattern}, which is not one of ${bumpPatterns.join(", ")}. To fix: declare one of these patterns in the application's pull request, and publish the service again`,
  );
}
