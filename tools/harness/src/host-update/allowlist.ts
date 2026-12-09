export const JUDGE_APP = "kore-judge[bot]";
export const MAIN_BRANCH = "main";
export const ROOT_APPLY_ROLES: readonly string[] = ["base", "neovim"];
export const ROLES_PREFIX = "infra/hosts/vps/roles/";
export const HOST_INPUT_PREFIXES: readonly string[] = [
  "infra/hosts/vps/",
  "infra/environments/vps/",
  "infra/environments/local/environment.yaml",
];
export const CHECK_WORKFLOW_PREFIX = ".github/workflows/";
export const UPDATER_PATHS: readonly string[] = [
  "tools/harness/src/host-update/",
  "tools/harness/src/cli/host-commands.ts",
  "tools/harness/src/cli/host.ts",
];
