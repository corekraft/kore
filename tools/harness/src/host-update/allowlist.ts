export const JUDGE_APP = "kore-judge[bot]";
export const MAIN_BRANCH = "main";
export const STOP_LABEL = "vps-host-update-stop";
export const ROLLOUT_STOP_LABEL = "vps-rollout-stop";
export const ACTIONS_APP = "github-actions";
export const APPLY_PREFIXES: readonly string[] = [
  "infra/hosts/vps/roles/base/files/",
  "infra/hosts/vps/roles/base/templates/",
  "infra/hosts/vps/roles/neovim/files/",
  "infra/hosts/vps/roles/neovim/templates/",
];
export const INERT_PREFIX = "docs/";
export const SETTINGS_PREFIXES: readonly string[] = [
  "docs/decisions/",
  "docs/domains/",
];
export const REQUIRED_RUNS: readonly {
  readonly workflow: string;
  readonly job: string;
}[] = [
  { workflow: ".github/workflows/check.yml", job: "check" },
  { workflow: ".github/workflows/check.yml", job: "scan" },
  { workflow: ".github/workflows/release.yaml", job: "release-gate" },
];
