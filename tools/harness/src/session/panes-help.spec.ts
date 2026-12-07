import { describe, expect, it } from "vitest";
import { restartHelp, stopHelp } from "./panes-help.js";

describe("the panes help on the reboot playbook", () => {
  it("names the host playbook and its wrapper in the stop and restart help, and does not say the playbook is unwired", () => {
    for (const { when } of [stopHelp, restartHelp]) {
      expect(when).toContain("infra/hosts/vps/reboot.yaml");
      expect(when).toContain("kore-agent-panes");
      expect(when).not.toMatch(/not wired|not delivered|not connected/);
    }
  });
});

describe("the panes stop help examples", () => {
  it("passes --yes in every example that stops panes, since stop without it stops nothing", () => {
    const stopping = stopHelp.examples.filter(({ command }) =>
      command.startsWith("harness panes stop"),
    );
    expect(stopping.length).toBeGreaterThan(0);
    for (const { command } of stopping) {
      expect(command.split(/\s+/), command).toContain("--yes");
    }
  });
});
