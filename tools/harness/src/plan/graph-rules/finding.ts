/**
 * The graph-check rules (ADR 0192): each rule reads the work graph and returns findings. A finding
 * names the issue it is about and how to fix it. The rules are pure: the caller reads GitHub.
 */

/** The rules, in the order their findings are listed. */
export const RULES = [
  "cycle",
  "critical-path",
  "shape",
  "activation",
  "decision",
  "owner-action",
  "shared-file",
  "cross-product",
] as const;

export type RuleName = (typeof RULES)[number];

/** An error fails the check; information only reports the graph's shape. */
export type Severity = "error" | "info";

export interface Finding {
  readonly rule: RuleName;
  readonly severity: Severity;
  /** The issue the finding is about: a cycle names its lowest issue. */
  readonly issue: number;
  /** What is wrong, naming the issues involved. */
  readonly message: string;
  /** How to fix it, in one sentence an author can act on. */
  readonly fix: string;
}
