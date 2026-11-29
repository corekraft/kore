import { describe, expect, it } from "vitest";
import { syncHelp } from "./lanes-help.js";

describe("the help of lanes sync", () => {
  it("describes what --dry-run prints and that it writes nothing", () => {
    expect(syncHelp.flags["dry-run"]).toMatch(/sends nothing to bd/);
  });

  it("describes the --json form of the dry run, so both flags are explained", () => {
    expect(syncHelp.flags["dry-run"]).toMatch(/--json/);
    expect(syncHelp.examples.map((example) => example.command)).toContain(
      "harness lanes sync --dry-run --json",
    );
  });

  it("says the bd database is resolved once with bd where and named before any write", () => {
    expect(syncHelp.effects.detail).toMatch(/bd where/);
    expect(syncHelp.effects.detail).toMatch(/names it before the first write/);
  });

  it("says the command mutates bd unless it is a dry run", () => {
    expect(syncHelp.effects.kind).toBe("mutates");
    expect(syncHelp.effects.detail).toMatch(/with --dry-run it reads/);
  });
});
