import { protectedPathEntry } from "../judge/index.js";

const SENSITIVE_KINDS = [
  "security",
  "secrets",
  "rights",
  "guards",
  "workflows",
] as const;

export type SensitiveKind = (typeof SENSITIVE_KINDS)[number];

const SENSITIVE_WORDS: Readonly<Record<SensitiveKind, ReadonlySet<string>>> = {
  security: new Set(["security", "networkpolicy", "networkpolicies"]),
  secrets: new Set([
    "secret",
    "secrets",
    "sops",
    "openbao",
    "vault",
    "credential",
    "credentials",
    "keychain",
    "token",
    "tokens",
  ]),
  rights: new Set([
    "auth",
    "caller",
    "callers",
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
    "gate",
    "gates",
    "admission",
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
  const parts = path
    .split(/[/\\_.-]|(?<=[a-z0-9])(?=[A-Z])/)
    .filter((part) => part.length > 0)
    .map((part) => part.toLowerCase());
  return parts.flatMap((part, index) =>
    part === "sign" && parts[index + 1] === "in"
      ? [part, "in", "signin"]
      : [part],
  );
}

function touches(kind: SensitiveKind, path: string): boolean {
  const folders = path.split("/").map((folder) => folder.toLowerCase());
  if (folders.some((folder) => SENSITIVE_FOLDERS[kind].has(folder))) {
    return true;
  }
  if (kind === "guards" && protectedPathEntry(path) !== undefined) {
    return true;
  }
  return words(path).some((word) => SENSITIVE_WORDS[kind].has(word));
}

export function sensitiveKinds(paths: readonly string[]): SensitiveKind[] {
  return SENSITIVE_KINDS.filter((kind) =>
    paths.some((path) => touches(kind, path)),
  );
}
