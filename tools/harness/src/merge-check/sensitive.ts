const SENSITIVE_KINDS = [
  "security",
  "secrets",
  "rights",
  "guards",
  "workflows",
] as const;

export type SensitiveKind = (typeof SENSITIVE_KINDS)[number];

const SENSITIVE_PATTERNS: Readonly<Record<SensitiveKind, RegExp>> = {
  security: /(^|\/)security([-./]|$)/i,
  secrets: /(^|\/)secrets?([-./]|$)/i,
  rights: /(^|\/)(access|rights?|permissions?|rbac|identity)([-./]|$)/i,
  guards:
    /(^|\/)(guards?|guardrails?|policy|policies|gatekeeper|merge-check|\.husky|\.claude)([-./]|$)/i,
  workflows: /(^|\/)\.github([-./]|$)/i,
};

export function sensitiveKinds(paths: readonly string[]): SensitiveKind[] {
  return SENSITIVE_KINDS.filter((kind) =>
    paths.some((path) => SENSITIVE_PATTERNS[kind].test(path)),
  );
}
