import { describe, expect, it } from "vitest";
import { proofRehearseHelp } from "./proof-rehearse-help.js";

describe("proof rehearse's help record", () => {
  it("says when to run it and when not to, and what it writes", () => {
    expect(proofRehearseHelp.when).toMatch(/passing rehearsal/);
    expect(proofRehearseHelp.whenNot).toMatch(/kubectl|kore local/);
    expect(proofRehearseHelp.effects).toMatchObject({ kind: "mutates" });
    expect(proofRehearseHelp.effects.detail).toMatch(/never runs kubectl/);
  });

  it("states the chart-only scope of the flag-off comparison", () => {
    expect(proofRehearseHelp.purpose).toMatch(/charts only/);
  });

  it("says where the two platform locks come from, and that a lock it cannot obtain refuses the rehearsal", () => {
    expect(proofRehearseHelp.purpose).toMatch(/kore local fetch-lock/);
    expect(proofRehearseHelp.purpose).toMatch(
      /template-images\.lock\.json.*gh release download/,
    );
    expect(proofRehearseHelp.exits[1]?.meaning).toMatch(/lock/);
  });

  it("requires --test, and says that with none it runs nothing", () => {
    expect(proofRehearseHelp.flags["test"]).toMatch(/Required/);
    expect(proofRehearseHelp.flags["test"]).toMatch(/runs nothing/);
  });

  it("documents exit 0 for a pass and exit 1 for a refusal or a failed part", () => {
    const codes = proofRehearseHelp.exits.map((exit) => exit.code);
    expect(codes).toEqual([0, 1]);
    expect(proofRehearseHelp.exits[1]?.meaning).toMatch(/refused/);
  });

  it("gives an example that names only flags the command declares", () => {
    for (const example of proofRehearseHelp.examples) {
      const flags = example.command.match(/--[a-z-]+/g) ?? [];
      expect(flags.every((flag) => flag === "--test")).toBe(true);
    }
  });
});
