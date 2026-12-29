import { describe, expect, it } from "vitest";
import { activate } from "./flag-activate-command.js";

describe("flag activate help on a rerun that changes the measurement proof", () => {
  it("says a rerun adds a record when the proof changes to or from measurement, not only when a ledger event is missing", () => {
    expect(activate.help.exits[0]?.meaning).toContain(
      "a rerun on a flag already on repairs a missing ledger event, and adds a record when the proof changes to measurement or from measurement",
    );
  });

  it("says the activation record is added once per flag and environment, and again when the proof changes to or from measurement", () => {
    expect(activate.help.effects.detail).toContain(
      "once per flag and environment, and again when its proof changes to measurement or from measurement",
    );
  });
});
