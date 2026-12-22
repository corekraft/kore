import { describe, expect, it } from "vitest";
import { restartHelp, stopHelp } from "./panes-help.js";

describe("the panes help on the removed host playbook", () => {
  it("says the playbook was removed, that no playbook calls these verbs now, and names the issue that removes --window", () => {
    for (const { when } of [stopHelp, restartHelp]) {
      expect(when).toContain("was removed with the kore-vps target");
      expect(when).toContain("no playbook calls these verbs now");
      expect(when).toContain("https://github.com/corekraft/kore/issues/8249");
      expect(when).not.toContain("reboot.yaml");
      expect(when).not.toMatch(/not wired|not delivered|not connected/);
    }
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

  it("says --window refuses, sends nothing, and names the issue that removes it, since no inventory holds a window now", () => {
    expect(stopHelp.purpose).toContain("sending nothing");
    expect(stopHelp.purpose).toContain(
      "https://github.com/corekraft/kore/issues/8249",
    );
    expect(stopHelp.purpose).not.toContain(
      "checks that the clock is inside the window",
    );
    expect(stopHelp.flags.window).toContain("refuses");
    expect(stopHelp.flags.window).toContain("cannot be read");
    expect(stopHelp.flags.window).toContain(
      "https://github.com/corekraft/kore/issues/8249",
    );
    expect(stopHelp.exits[1]?.meaning).toContain("window");
  });

  it("says --yes does not stop a live pane another session created, so no help offers it as the way past one", () => {
    expect(stopHelp.purpose).toContain("--yes does not stop it");
    expect(stopHelp.when).not.toMatch(/--yes[^.]*another session's pane/);
  });
});
