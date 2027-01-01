import { describe, expect, it } from "vitest";
import {
  ACTIONS_APP,
  APPLY_PREFIXES,
  INERT_PREFIX,
  JUDGE_APP,
  MAIN_BRANCH,
  REQUIRED_RUNS,
  ROLLOUT_STOP_LABEL,
  SETTINGS_PREFIXES,
  STOP_LABEL,
} from "./allowlist.js";

describe("the host update lists", () => {
  it("applies only the files and templates of the base and neovim roles", () => {
    expect([...APPLY_PREFIXES]).toEqual([
      "infra/hosts/vps/roles/base/files/",
      "infra/hosts/vps/roles/base/templates/",
      "infra/hosts/vps/roles/neovim/files/",
      "infra/hosts/vps/roles/neovim/templates/",
    ]);
  });

  it("leaves only docs inert, less the folders a required check takes a setting from", () => {
    expect(INERT_PREFIX).toBe("docs/");
    expect([...SETTINGS_PREFIXES]).toEqual([
      "docs/decisions/",
      "docs/domains/",
    ]);
  });

  it("pins the three check runs by workflow file and job", () => {
    expect([...REQUIRED_RUNS]).toEqual([
      { workflow: ".github/workflows/check.yml", job: "check" },
      { workflow: ".github/workflows/check.yml", job: "scan" },
      { workflow: ".github/workflows/release.yaml", job: "release-gate" },
    ]);
  });

  it("names the app that runs them, the judge app and the main branch", () => {
    expect(ACTIONS_APP).toBe("github-actions");
    expect(JUDGE_APP).toBe("kore-judge[bot]");
    expect(MAIN_BRANCH).toBe("main");
  });

  it("names the one label that holds the host update stopped", () => {
    expect(STOP_LABEL).toBe("vps-host-update-stop");
  });

  it("names the one label that holds the rollout stopped", () => {
    expect(ROLLOUT_STOP_LABEL).toBe("vps-rollout-stop");
  });

  it("no allowlist prefix covers the judge role path", () => {
    const judgePath = "infra/hosts/vps/roles/judge/";
    const prefixes = [...APPLY_PREFIXES, INERT_PREFIX, ...SETTINGS_PREFIXES];
    expect(
      prefixes.filter(
        (prefix) =>
          judgePath.startsWith(prefix) || prefix.startsWith(judgePath),
      ),
    ).toEqual([]);
  });
});
