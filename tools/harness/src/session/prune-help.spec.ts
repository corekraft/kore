import { describe, expect, it } from "vitest";
import { pruneHelp } from "./prune-help.js";

describe("the help of session prune", () => {
  it("declares a command that mutates only with its flags, apply and require-check, and one optional operand, the worktree name", () => {
    expect(pruneHelp.effects.kind).toBe("mutates");
    expect(Object.keys(pruneHelp.flags)).toStrictEqual([
      "apply",
      "require-check",
    ]);
    expect(pruneHelp.operand).toContain("folder name");
  });

  it("says without --apply it writes nothing and removes no worktree or branch", () => {
    expect(pruneHelp.effects.detail).toContain(
      "without --apply it writes nothing and removes no worktree or branch",
    );
  });

  it("says with --apply it records each removal as worktree.pruned, then removes the merged clean worktrees and deletes their branches", () => {
    expect(pruneHelp.effects.detail).toContain(
      "with --apply it records each removal as worktree.pruned in the ledger, then removes each merged clean agent worktree and force-deletes its branch",
    );
  });

  it("describes --apply as the removal of each would-remove worktree, with a refusal kept and its reason printed", () => {
    expect(pruneHelp.flags.apply).toContain("would-remove");
    expect(pruneHelp.flags.apply).toContain("kept");
    expect(pruneHelp.flags.apply).toContain("reason");
  });

  it("says the apply recheck covers the merge and the clean worktree, and promises no live-terminal recheck the pass does not make", () => {
    expect(pruneHelp.flags.apply).toContain(
      "after rechecking that its pull request is merged and the worktree is clean. A candidate",
    );
    expect(pruneHelp.flags.apply).not.toContain("live hc terminal");
  });

  it("names --apply in an example, so the help shows the mutating form", () => {
    expect(pruneHelp.examples.map((example) => example.command)).toContain(
      "harness session prune --apply",
    );
  });

  it("states the rule for an agent worktree as one complete sentence", () => {
    expect(pruneHelp.purpose).toContain(
      "An agent worktree under .claude/worktrees is listed as would remove when its branch has a merged pull request with the worktree's HEAD, the worktree is clean, and no live hc terminal is at it.",
    );
    expect(pruneHelp.purpose).not.toContain("is would remove");
  });

  it("names its three exits: 0 when the listing prints, 1 when the checkout or git cannot be read, 2 when the name matches no worktree", () => {
    expect(pruneHelp.exits.map((exit) => exit.code)).toStrictEqual([0, 1, 2]);
  });

  it("says --json prints apply false, the worktrees with their verdicts, and an empty removals list", () => {
    expect(pruneHelp.purpose).toContain(
      "With --json, it prints one object with apply false, the worktrees with their verdicts, and an empty removals list.",
    );
  });

  it("says --apply with --json prints apply true and one removal per candidate, with its path and message or reason", () => {
    expect(pruneHelp.purpose).toContain(
      "With --apply and --json, it prints one object with apply true, the worktrees with their verdicts, and a removals list with one entry per would-remove worktree, giving its path and either its message or its refusal reason.",
    );
    expect(pruneHelp.purpose).not.toContain("--json is refused");
  });

  it("no longer exits 1 for --apply with --json", () => {
    expect(
      pruneHelp.exits.find((exit) => exit.code === 1)?.meaning,
    ).not.toContain("--apply was given with --json");
  });
});
