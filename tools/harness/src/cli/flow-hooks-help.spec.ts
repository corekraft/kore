// The `flow hooks` help record: it names each flag the command takes, its three exit codes, and that it writes nothing.
import { describe, expect, it } from "vitest";
import { hooksHelp } from "./flow-hooks-help.js";

describe("flow hooks help", () => {
  it("names each flag the command takes, with its default", () => {
    expect(Object.keys(hooksHelp.flags ?? {})).toEqual([
      "since",
      "until",
      "ledger",
    ]);
    expect(hooksHelp.flags?.["since"]).toContain("an hour before now");
    expect(hooksHelp.flags?.["until"]).toContain("Default: now");
  });

  it("gives the exit codes it can return: 0 printed, 1 no ledger, 2 a bad window", () => {
    expect(hooksHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
  });

  it("is read-only, and says so", () => {
    expect(hooksHelp.effects.kind).toBe("read-only");
    expect(hooksHelp.effects.detail).toContain("writes nothing");
  });

  it("gives a worked example for the default window and one for a bounded window", () => {
    expect(hooksHelp.examples.map((example) => example.command)).toEqual([
      "harness flow hooks",
      "harness flow hooks --since 2026-11-29T10:00:00Z --until 2026-11-29T10:30:00Z --json",
    ]);
  });
});
