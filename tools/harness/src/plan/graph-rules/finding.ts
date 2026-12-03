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

export type Severity = "error" | "info";

export interface Finding {
  readonly rule: RuleName;
  readonly severity: Severity;
  readonly issue: number;
  readonly message: string;
  readonly fix: string;
}
