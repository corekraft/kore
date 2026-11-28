import type { DenyRule, Mode } from "../guardrail/index.js";

/** What the guard decides about one tool call. */
export type Verdict =
  | { action: "allow" }
  | {
      action: "block" | "warn";
      rule: string;
      message: string;
      /** A joined warning: every rule it names, so each is recorded. */
      rules?: string[];
    };

/** A rule's decision to block or warn. */
export type Hit = Exclude<Verdict, { action: "allow" }>;

/** A rule's finding: absent when the rule has nothing to say. */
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

/** What the rules may read: the repository root, its files, and each rule's mode. */
export interface GuardContext {
  root: string;
  /** The directory the command runs in: the payload's cwd, else the root. */
  readonly cwd: string;
  /** The home directory a leading ~ expands to, as the shell expands it. */
  readonly home: string;
  /** True only when the host's Bash tool is verified to run bash; absent means not verified, and the zsh rules keep guarding. */
  readonly verifiedBash?: boolean;
  /** True only while gated-help-exempt is on in the local overlay, so a writer's help request on a gated command passes; absent means off. */
  readonly helpExempt?: boolean;
  /** True only while factory-roles is on in the local overlay and the call's role is a flagged one, so the guard binds it; absent means off. */
  readonly factoryRoles?: boolean;
  /** The role the session record of this hc terminal names; absent means the payload's agent_type decides. */
  readonly role?: string;
  /** The platform domain KORE_PLATFORM_DOMAIN names on this machine, lower-cased; absent when unset (ADR 0164). */
  readonly platformDomain?: string;
  readFile(path: string): Promise<string>;
  /** Whether any path under a directory (the cwd by default) matches a shell glob; the bare-glob rule reads it. */
  globMatches(pattern: string, directory?: string): Promise<boolean>;
  /** A rule's mode from the guardrail inventory. */
  modeOf(rule: string): Mode;
  /** The inventory's deny rules; those in audit mode warn here, since a settings deny cannot. */
  denyRules: readonly DenyRule[];
}

/** A finding as its rule's mode decides it: enforce blocks, audit warns. */
export function applyMode<T extends Finding>(finding: T, ctx: GuardContext): T {
  if (finding === null) {
    return finding;
  }
  const action = ctx.modeOf(finding.rule) === "audit" ? "warn" : "block";
  return { ...finding, action };
}

/**
 * Weighs findings that already carry their rule's mode: the first block wins;
 * otherwise every warning is joined, one per rule, into one verdict.
 */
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
    rules: warnings.map((hit) => hit.rule),
  };
}
