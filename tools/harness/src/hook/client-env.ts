// The environment the hook client sends the resident server (#2354): only the variables a hook reads, or
// passes on to the git, npm and linter runs it makes. A name that looks like a secret is left out even under
// a prefix that is kept, so no token reaches the server. Pure.

/** Variables kept by exact name. */
const NAMES = new Set([
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "LANG",
  "LANGUAGE",
  "TERM",
  "TMPDIR",
  "TZ",
  "CLAUDECODE",
  "XDG_RUNTIME_DIR",
  "XDG_CONFIG_HOME",
  "XDG_CACHE_HOME",
  "XDG_DATA_HOME",
  "XDG_STATE_HOME",
]);

/** Variables kept by prefix: the session's (KORE_, HC_, CLAUDE_), git's, the locale's and the tools'. */
const PREFIXES = [
  "KORE_",
  "HC_",
  "CLAUDE_",
  "GIT_",
  "LC_",
  "MISE_",
  "NODE_",
  "npm_config_",
];

const SECRET = /TOKEN|SECRET|PASSWORD|PASSPHRASE|CREDENTIAL|KEY/i;

const kept = (name: string): boolean =>
  (NAMES.has(name) || PREFIXES.some((prefix) => name.startsWith(prefix))) &&
  !SECRET.test(name);

/** The variables a hook call needs, as text: an unset one is left out. */
export function hookEnv(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && kept(entry[0]),
    ),
  );
}
