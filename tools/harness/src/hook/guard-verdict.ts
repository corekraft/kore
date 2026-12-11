import type { DenyRule, Mode } from "../guardrail/index.js";

export type Verdict =
  | { action: "allow" }
  | {
      action: "block" | "warn";
      rule: string;
      message: string;
      rules?: string[];
    };

export type Hit = Exclude<Verdict, { action: "allow" }>;

export type Finding = Hit | null;

export const block = (rule: string, message: string): Hit => ({
  action: "block",
  rule,
  message: `[guard:${rule}] ${message}`,
});

export const warn = (rule: string, message: string): Hit => ({
  action: "warn",
  rule,
  message: `[guard:${rule}] ${message}`,
});

export const allow: Verdict = { action: "allow" };

export interface GuardContext {
  root: string;
  readonly cwd: string;
  readonly home: string;
  readonly verifiedBash?: boolean;
  readonly helpExempt?: boolean;
  readonly role?: string;
  readonly lookupFailure?: string;
  readonly platformDomain?: string;
  readFile(path: string): Promise<string>;
  globMatches(pattern: string, directory?: string): Promise<boolean>;
  modeOf(rule: string): Mode;
  denyRules: readonly DenyRule[];
}

export function applyMode<T extends Finding>(finding: T, ctx: GuardContext): T {
  if (finding === null) {
    return finding;
  }
  const action = ctx.modeOf(finding.rule) === "audit" ? "warn" : "block";
  return { ...finding, action };
}

export function weigh(findings: readonly Finding[]): Verdict {
  const hits = findings.filter((finding): finding is Hit => finding !== null);
  const blocked = hits.find((hit) => hit.action === "block");
  if (blocked) {
    return blocked;
  }
  const warnings = hits.filter(
    (hit, index) => hits.findIndex((h) => h.rule === hit.rule) === index,
  );
  const [first] = warnings;
  if (first === undefined) {
    return allow;
  }
  return {
    ...first,
    message: warnings.map((hit) => hit.message).join("\n"),
    rules: [...new Set(hits.flatMap((hit) => hit.rules ?? [hit.rule]))],
  };
}
