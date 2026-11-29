import { describe, expect, it } from "vitest";
import { proofSlotsHelp } from "./proof-slots-help.js";

describe("proof slots help", () => {
  it("declares no flag and no operand, since the command takes none beyond --json", () => {
    expect(proofSlotsHelp.flags).toEqual({});
    expect(proofSlotsHelp.operand).toBeUndefined();
  });

  it("names the read-only effect, so a reader knows it writes nothing", () => {
    expect(proofSlotsHelp.effects.kind).toBe("read-only");
  });

  it("exits 0 once the order is read, and 1 when a read is refused", () => {
    expect(proofSlotsHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
  });

  it("gives an example that names the command as the harness runs it", () => {
    expect(proofSlotsHelp.examples).toEqual([
      expect.objectContaining({ command: "harness proof slots" }),
    ]);
  });
});
