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

  it("states the rule for an agent worktree as one complete sentence", () => {
    expect(pruneHelp.purpose).toContain(
      "An agent worktree under .claude/worktrees is listed as would remove when its branch has a merged pull request with the worktree's HEAD, the worktree is clean, and no live hc terminal is at it.",
    );
    expect(pruneHelp.purpose).not.toContain("is would remove");
  });

  it("names its two exits: 0 when the listing prints, 1 when the checkout or git cannot be read", () => {
    expect(pruneHelp.exits.map((exit) => exit.code)).toStrictEqual([0, 1]);
  });

  it("says --json prints apply false, the worktrees with their verdicts, and an empty removals list", () => {
    expect(pruneHelp.purpose).toContain(
      "With --json, it prints one object with apply false, the worktrees with their verdicts, and an empty removals list.",
    );
  });
});
