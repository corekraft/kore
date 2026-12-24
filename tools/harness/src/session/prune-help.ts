import type { CommandHelp } from "../runtime/index.js";

export const pruneHelp: CommandHelp = {
  purpose:
    "Lists each git worktree with what a prune would do to it. An agent worktree under .claude/worktrees is listed as would remove when its branch has a merged pull request with the worktree's HEAD, the worktree is clean, and no live hc terminal is at it. Every other entry is kept, with its reason printed after kept:. Without --apply it prints one line per entry in git's order, then the count of would-remove and kept entries, and removes nothing. With --apply it removes each would-remove worktree and deletes its branch, printing each removal, or each refusal with its reason after kept:, then the count removed and kept. With a worktree name, such as issue-1234, the same listing or pass covers only that worktree, the folder name under .claude/worktrees; a name that matches no worktree there is refused with exit 2, and no other worktree is touched. With --json, it prints one object with apply false, the worktrees with their verdicts, and an empty removals list. With --apply and --json, it prints one object with apply true, the worktrees with their verdicts, and a removals list with one entry per would-remove worktree, giving its path and either its message or its refusal reason.",
  when: "To see which merged session worktrees a prune would remove, or why a worktree is kept, before any worktree is removed; then, once that listing is right, with --apply to remove them. Give a worktree name to do this for one worktree only.",
  whenNot:
    "To end a session's pane, use hc kill and then hc rm on its terminal; this command removes only merged, clean agent worktrees. To see the verdicts without removing anything, run it without --apply.",
  flags: {
    apply:
      "Removes each would-remove worktree: records worktree.pruned in the ledger with its path, branch and HEAD sha, removes the worktree without force, and force-deletes its branch, after rechecking that its pull request is merged and the worktree is clean. A candidate that fails the recheck is kept and its reason printed, and every other entry is kept with its reason. With --json, each candidate's outcome is a removals entry instead of a printed line.",
    "require-check":
      "Makes a blind pass fail: when hc cannot be listed, or a live terminal's cwd cannot be resolved, and at least one agent worktree needed that check, it exits 1 and removes nothing, instead of keeping each worktree with its reason and exiting 0.",
  },
  operand:
    "The folder name of one agent worktree under .claude/worktrees, such as issue-1234. The listing or the pass then covers only that worktree, and a refusal names the command to rerun it with that name. Omit it to cover every worktree.",
  examples: [
    {
      command: "harness session prune",
      shows:
        "each entry as would remove or kept with its reason, then the count of each and that nothing was changed; exit 0",
    },
    {
      command: "harness session prune --apply",
      shows:
        "each would-remove worktree removed and its branch deleted, or kept with its reason, then the count removed and kept; exit 0",
    },
    {
      command: "harness session prune issue-1234 --apply",
      shows:
        "the named worktree removed and its branch deleted, or kept with its reason, and no other worktree touched; exit 0",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "every other completed pass: the listing printed, or with --apply the pass ran, whatever the verdicts or refusals are",
    },
    {
      code: 1,
      meaning:
        "the main checkout could not be found, git worktree list failed, or with --require-check the hc check was blind (hc could not be listed, or a live terminal's cwd could not be resolved) while at least one agent worktree needed it, so nothing was pruned; stderr names the hc failure and its fix",
    },
    {
      code: 2,
      meaning:
        "a usage error: the name given matches no worktree under .claude/worktrees; stderr names it",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads git worktree list, the merge state of each agent branch through gh and git, and the hc terminal list; without --apply it writes nothing and removes no worktree or branch; with --apply it records each removal as worktree.pruned in the ledger, then removes each merged clean agent worktree and force-deletes its branch; with a name, only that one worktree is read and, with --apply, removed",
  },
  seeAlso: ["session check"],
};
