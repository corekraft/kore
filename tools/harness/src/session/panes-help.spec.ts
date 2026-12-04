import { describe, expect, it } from "vitest";
import { stopHelp } from "./panes-help.js";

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
