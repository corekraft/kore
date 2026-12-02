import type { LedgerEvent } from "../ledger/index.js";
import type { Span } from "./intervals.js";
import { guardBlocks } from "./outcomes.js";

export const KNOWN_GUARD_RULES: readonly string[] = [
  "append-only",
  "bare-glob",
  "coverage-threshold",
  "destructive",
  "equals-word",
  "flag-activation",
  "guardrail-demotion",
  "helm-context",
  "idea-issue-body",
  "idea-issue-close",
  "idea-outcome",
  "image-digest",
  "kubectl-context",
  "no-verify",
  "role-no-merge",
  "role-read-only",
  "role-worktree",
  "secret-path",
  "sops-plaintext",
  "unquoted-glob",
  "unquoted-heredoc-tag",
];

export type GuardBlocksByRule = Record<string, number>;

export function guardBlocksByRule(
  events: LedgerEvent[],
  window: Span,
): GuardBlocksByRule {
  const counts: GuardBlocksByRule = Object.fromEntries(
    KNOWN_GUARD_RULES.map((rule) => [rule, 0]),
  );
  for (const { rule, blocks } of guardBlocks(events, window)) {
    counts[rule] = blocks;
  }
  return counts;
}
