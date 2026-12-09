import { describe, expect, it } from "vitest";
import {
  CHECK_WORKFLOW_PREFIX,
  HOST_INPUT_PREFIXES,
  JUDGE_APP,
  MAIN_BRANCH,
  ROOT_APPLY_ROLES,
  ROLES_PREFIX,
  UPDATER_PATHS,
} from "./allowlist.js";

describe("host update allowlist", () => {
  it("lets the root apply run only the base and neovim roles", () => {
    expect([...ROOT_APPLY_ROLES]).toEqual(["base", "neovim"]);
  });

  it("never lets the root apply run a role the host update ruling excludes", () => {
    for (const role of [
      "k3s",
      "incus",
      "network",
      "sshd",
      "tailscale",
      "openbao",
      "agents",
      "agent-panes",
    ]) {
      expect(ROOT_APPLY_ROLES).not.toContain(role);
    }
  });

  it("names the host tree, the vps overlay and the local overlay the playbook reads as the host inputs", () => {
    expect([...HOST_INPUT_PREFIXES]).toEqual([
      "infra/hosts/vps/",
      "infra/environments/vps/",
      "infra/environments/local/environment.yaml",
    ]);
  });

  it("places the host roles under the host tree", () => {
    expect(ROLES_PREFIX).toBe("infra/hosts/vps/roles/");
    expect(ROLES_PREFIX.startsWith(HOST_INPUT_PREFIXES[0] ?? "")).toBe(true);
  });

  it("names the check workflows, the updater, the judge app and the main branch", () => {
    expect(CHECK_WORKFLOW_PREFIX).toBe(".github/workflows/");
    expect([...UPDATER_PATHS]).toEqual([
      "tools/harness/src/host-update/",
      "tools/harness/src/cli/host-commands.ts",
      "tools/harness/src/cli/host.ts",
    ]);
    expect(JUDGE_APP).toBe("kore-judge[bot]");
    expect(MAIN_BRANCH).toBe("main");
  });
});
