import { describe, expect, it } from "vitest";
import { decisionApproveAllHelp } from "./decision-approve-all-help.js";

// The help record is data. These tests pin what it must say: that the command mutates, that an approve all reads
// the inbox as it stood, that a tagged approve all does nothing, that --dry-run writes nothing, and its exits.

describe("the decision approve-all help record", () => {
  it("states its purpose, when and whenNot as text", () => {
    expect(decisionApproveAllHelp.purpose.trim()).not.toBe("");
    expect(decisionApproveAllHelp.when.trim()).not.toBe("");
    expect(decisionApproveAllHelp.whenNot.trim()).not.toBe("");
  });

  it("says the inbox is read as it stood when the reply was written, and a decision added later is not touched", () => {
    expect(decisionApproveAllHelp.purpose).toMatch(/as the issue body stood/);
    expect(decisionApproveAllHelp.purpose).toMatch(/never touched/);
  });

  it("says a tagged approve all does nothing, and a rerun posts nothing twice", () => {
    expect(decisionApproveAllHelp.purpose).toMatch(/tagged approve all/);
    expect(decisionApproveAllHelp.purpose).toMatch(/posts nothing twice/);
  });

  it("says it mutates, and that --dry-run writes nothing", () => {
    expect(decisionApproveAllHelp.effects.kind).toBe("mutates");
    expect(decisionApproveAllHelp.effects.detail).toMatch(
      /With --dry-run it writes nothing/,
    );
    expect(decisionApproveAllHelp.flags["dry-run"]).toMatch(/closing no issue/);
  });

  it("says an approve all it cannot read is skipped, only the newest one fails the run, and a refused decision exits 0", () => {
    const [ok, failed] = decisionApproveAllHelp.exits;
    expect(ok?.meaning).toMatch(/refused/);
    expect(ok?.meaning).toMatch(/skipped/);
    expect(failed?.meaning).toMatch(/newest untagged approve all/);
  });

  it("names the command in its examples and exits 0 and 1 with their meanings", () => {
    expect(
      decisionApproveAllHelp.examples.map((example) => example.command),
    ).toContain("harness decision approve-all --dry-run");
    expect(decisionApproveAllHelp.exits.map((exit) => exit.code)).toEqual([
      0, 1,
    ]);
  });
});
