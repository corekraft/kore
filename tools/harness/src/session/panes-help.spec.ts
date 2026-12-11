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

describe("the panes stop help on the brief file", () => {
  it("says the brief file is written only while the panes-stop-brief-file flag is on, and that the flag off keeps stop as on main", () => {
    expect(stopHelp.purpose).toContain(
      "While the panes-stop-brief-file flag is on in the local overlay",
    );
    expect(stopHelp.purpose).toContain(
      "While the flag is off, such a launch is recorded with its reason and no argv, as on main",
    );
  });
});

describe("the panes stop help examples", () => {
  it("passes --yes or --window in every example that stops panes, since stop without either stops nothing", () => {
    const stopping = stopHelp.examples.filter(({ command }) =>
      command.startsWith("harness panes stop"),
    );
    expect(stopping.length).toBeGreaterThan(0);
    for (const { command } of stopping) {
      const words = command.split(/\s+/);
      expect(
        words.includes("--yes") || words.includes("--window"),
        command,
      ).toBe(true);
    }
  });

  it("shows the window stop, and says it notifies each pane and waits the grace period first", () => {
    expect(
      stopHelp.examples.some(({ command }) =>
        command.split(/\s+/).includes("--window"),
      ),
    ).toBe(true);
    expect(stopHelp.purpose).toContain("--window");
    expect(stopHelp.purpose).toContain("grace period");
    expect(stopHelp.purpose).toContain("notice");
  });

  it("says --window refuses, sends nothing, outside the window the inventory names or when it cannot be read", () => {
    expect(stopHelp.purpose).toContain("infra/hosts/vps/inventory.yaml");
    expect(stopHelp.purpose).toContain("sending nothing");
    expect(stopHelp.flags.window).toContain("refuses");
    expect(stopHelp.flags.window).toContain("cannot be read");
    expect(stopHelp.exits[1]?.meaning).toContain("window");
  });

  it("says --yes does not stop a live pane another session created, so no help offers it as the way past one", () => {
    expect(stopHelp.purpose).toContain("--yes does not stop it");
    expect(stopHelp.when).not.toMatch(/--yes[^.]*another session's pane/);
  });
});
