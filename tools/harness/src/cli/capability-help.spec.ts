// The help record of `capability status`: each flag it takes is described, its exits are the two it returns, and its effects say that only --write changes a file (ADR 0193, AGENTS.md read-only by default).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { describe, expect, it } from "vitest";
import { statusHelp } from "./capability-help.js";

describe("the capability status help record", () => {
  it("describes each flag the command takes, and nothing it does not take", () => {
    expect(Object.keys(statusHelp.flags).sort()).toEqual(["check", "write"]);
    expect(
      Object.values(statusHelp.flags).every((text) => text.length > 0),
    ).toBe(true);
  });

  it("names the two exits the run returns: 0 when the statuses hold, 1 when they do not or a problem refuses", () => {
    expect(statusHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
  });

  it("says a plain run and --check write nothing, and that --write is the only change to a file", () => {
    expect(statusHelp.effects.kind).toBe("mutates");
    expect(statusHelp.effects.detail).toContain("with --write");
    expect(statusHelp.effects.detail).toContain("writes nothing");
  });
});
