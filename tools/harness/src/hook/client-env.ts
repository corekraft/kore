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
