import { describe, expect, it } from "vitest";
import { pruneHelp } from "./prune-help.js";

describe("the help of session prune", () => {
  it("declares a read-only command that takes no flag and no operand", () => {
    expect(pruneHelp.effects.kind).toBe("read-only");
    expect(pruneHelp.flags).toStrictEqual({});
    expect(pruneHelp.operand).toBeUndefined();
  });

  it("says it writes nothing and removes no worktree or branch", () => {
    expect(pruneHelp.effects.detail).toContain("writes nothing");
    expect(pruneHelp.effects.detail).toContain("removes no worktree or branch");
  });

  it("names its three exits: 0 when the listing prints, 1 when the checkout or git cannot be read, 2 for --json", () => {
    expect(pruneHelp.exits.map((exit) => exit.code)).toStrictEqual([0, 1, 2]);
  });
});
