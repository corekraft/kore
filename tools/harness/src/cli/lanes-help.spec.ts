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

  it("says the bd database is resolved once with bd where and named before any read or write", () => {
    expect(syncHelp.effects.detail).toMatch(/bd where/);
    expect(syncHelp.effects.detail).toMatch(
      /names it before any read or write/,
    );
  });

  it("describes exit 1 as the code reports it: stderr names the failed read or write and gh's or bd's error, and the database line goes to stdout, or stderr under --json", () => {
    const exit1 = syncHelp.exits.find((exit) => exit.code === 1)?.meaning;
    expect(exit1).toMatch(
      /stderr names the read or write that failed and gh's or bd's error/,
    );
    expect(exit1).toMatch(/on stdout, or on stderr under --json/);
    expect(exit1).not.toMatch(/stderr names the database/);
  });

  it("shows the bd database line first in every example's output, where the command prints it", () => {
    for (const example of syncHelp.examples) {
      expect(example.shows).toMatch(/bd database/);
    }
  });

  it("says the command mutates bd unless it is a dry run", () => {
    expect(syncHelp.effects.kind).toBe("mutates");
    expect(syncHelp.effects.detail).toMatch(/with --dry-run it reads/);
  });
});
