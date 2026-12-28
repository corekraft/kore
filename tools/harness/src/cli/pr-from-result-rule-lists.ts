export const NAME_LIMIT = 200;

export const PROD_TOKEN_PATTERN = /(^|[/._-])prod([/._-]|$)/;
export const KEY_FILE_PATTERN =
  /(\.(key|pem|age|p12|pfx|jks|keystore)|(^|\/)id_(rsa|ed25519|ecdsa)[^/]*)$/;
export const HOOK_CONFIGURATION_PATTERN =
  /^(?:(lint-staged|commitlint)\.config\.[cm]?[jt]s)$/;
export const MISE_CONFIGURATION_PATTERN =
  /^(?:\.?mise(rc)?(\.[a-z0-9_.-]*)?\.toml)$/;

export const REFUSED_FOLDERS: readonly (readonly string[])[] = [
  ["apps", "agent-runtime", "src"],
  ["apps", "grants"],
  ["apps", "credential-provider"],
  ["tools", "kore", "src", "security"],
  ["tools", "kore", "src", "ticket-result"],
  ["tools", "kore", "integration", "contracts"],
];

export const REFUSED_WORDS: readonly string[] = [
  "guard",
  "policy",
  "policies",
  "admission",
  "authoriz",
  "authz",
  "rbac",
  "permission",
  "credential",
  "secret",
  "grants",
  "security",
  "signin",
  "sign-in",
  "login",
  "token",
  "keycloak",
  "session",
  "password",
];

export const REFUSED_NAMES: readonly string[] = [
  "auth",
  "access",
  "identity",
  "gate",
  "gates",
  "resources",
  "migrations",
  "migration",
];

export const IMAGE_FILES: readonly string[] = [
  "apps/agent-runtime/image/relay.py",
  "apps/agent-runtime/image/test_relay.py",
];

export const PROTECTED_FOLDERS_FROM_THE_ROOT: readonly string[] = [
  ".github",
  "skills",
  "tools/harness",
  "tools/kore/.husky",
  "infra/hosts",
  "infra/environments",
];

export const PROTECTED_FOLDERS_AT_EACH_DEPTH: readonly string[] = [
  ".claude",
  ".codex",
  ".agents",
  ".gemini",
  ".cursor",
  ".vscode",
  ".idea",
  ".zed",
  ".devcontainer",
  ".husky",
  ".direnv",
  ".yarn",
  ".cargo",
  ".gradle",
  ".venv",
  "node_modules",
  ".kore",
  "mise",
  ".mise",
  "mise-tasks",
  ".mise-tasks",
];

export const PROTECTED_FILE_NAMES: readonly string[] = [
  "agents.md",
  "agents.override.md",
  "claude.md",
  "claude.local.md",
  "gemini.md",
  ".cursorrules",
  ".mcp.json",
  ".envrc",
  ".env",
  ".npmrc",
  ".yarnrc",
  ".yarnrc.yml",
  ".pnpmfile.cjs",
  "bunfig.toml",
  "rust-toolchain",
  "rust-toolchain.toml",
  ".tool-versions",
  ".sops.yaml",
  "binding.gyp",
  ".gitattributes",
  ".gitmodules",
];

export const PROTECTED_NAME_PREFIXES: readonly string[] = [
  ".env.",
  ".trufflehog-exclude",
  ".lintstagedrc",
  ".commitlintrc",
];

export const SECRET_PATTERNS: readonly RegExp[] = [
  /gh[pousr]_[A-Za-z0-9]{36}/,
  /github_pat_[A-Za-z0-9_]{50}/,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:\\[rn]|\s)*[A-Za-z0-9+/]{40}/,
];

export const CREDENTIAL_PREFIX = ["sk", "ant", ""].join("-");

export const CREDENTIAL_MARKS: readonly string[] = [
  CREDENTIAL_PREFIX,
  "claudeAiOauth",
  "accessToken",
  "refreshToken",
];

export const CREDENTIAL_PATTERNS: readonly RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{20,}/,
  /claudeAiOauth\\?"\s*:\s*\{/,
  /(?<=(?:accessToken|refreshToken)\\?"\s{0,8}:\s{0,8}\\?")[^"\\\s]{20,}/,
];
