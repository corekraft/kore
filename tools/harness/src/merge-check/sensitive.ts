const SENSITIVE_KINDS = [
  "security",
  "secrets",
  "rights",
  "guards",
  "workflows",
] as const;

export type SensitiveKind = (typeof SENSITIVE_KINDS)[number];

const SENSITIVE_WORDS: Readonly<Record<SensitiveKind, ReadonlySet<string>>> = {
  security: new Set(["security"]),
  secrets: new Set([
    "secret",
    "secrets",
    "sops",
    "openbao",
    "vault",
    "credential",
    "credentials",
  ]),
  rights: new Set([
    "access",
    "right",
    "rights",
    "permission",
    "permissions",
    "rbac",
    "identity",
    "keycloak",
    "role",
    "roles",
    "rolebinding",
    "clusterrole",
    "authz",
    "authorizer",
    "signin",
    "grant",
    "grants",
  ]),
  guards: new Set([
    "guard",
    "guards",
    "guardrail",
    "guardrails",
    "policy",
    "policies",
    "gatekeeper",
  ]),
  workflows: new Set(["workflow", "workflows"]),
};

const SENSITIVE_FOLDERS: Readonly<Record<SensitiveKind, ReadonlySet<string>>> =
  {
    security: new Set(),
    secrets: new Set(),
    rights: new Set(),
    guards: new Set([
      ".husky",
      ".claude",
      "merge-check",
      "judge",
      "approve",
      "sender",
      "hook",
      "hooks",
      "ruleset",
      "rulesets",
    ]),
    workflows: new Set([".github"]),
  };

function words(path: string): string[] {
  return path
    .split(/[/\\_.-]|(?<=[a-z0-9])(?=[A-Z])/)
    .filter((word) => word.length > 0)
    .map((word) => word.toLowerCase());
}

function touches(kind: SensitiveKind, path: string): boolean {
  const folders = path.split("/").map((folder) => folder.toLowerCase());
  if (folders.some((folder) => SENSITIVE_FOLDERS[kind].has(folder))) {
    return true;
  }
  return words(path).some((word) => SENSITIVE_WORDS[kind].has(word));
}

export function sensitiveKinds(paths: readonly string[]): SensitiveKind[] {
  return SENSITIVE_KINDS.filter((kind) =>
    paths.some((path) => touches(kind, path)),
  );
}
