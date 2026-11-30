import type { CommandHelp } from "../runtime/index.js";

export const pruneHelp: CommandHelp = {
  purpose:
    "Lists each git worktree with what a prune would do to it, and removes nothing. An agent worktree under .claude/worktrees is listed as would remove when its branch has a merged pull request with the worktree's HEAD, the worktree is clean, and no live hc terminal is at it. Every other entry is kept, with its reason printed after kept:. It prints one line per entry in git's order, then the count of would-remove and kept entries. It reads git worktree list, the merge state through gh and git, and the hc terminal list; it removes no worktree and deletes no branch.",
  when: "To see which merged session worktrees a prune would remove, or why a worktree is kept, before any worktree is removed.",
  whenNot:
    "To remove one session's worktree once its pull request is merged, use session close <name> --remove-worktree. This command only lists.",
  flags: {},
  examples: [
    {
      command: "harness session prune",
      shows:
        "each entry as would remove or kept with its reason, then the count of each and that nothing was changed; exit 0",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the listing printed, whatever the verdicts are",
    },
    {
      code: 1,
      meaning:
        "the main checkout could not be found, or git worktree list failed",
    },
    {
      code: 2,
      meaning:
        "a usage error: --json, which this command does not take until #2794 builds its JSON output",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads git worktree list, the merge state of each agent branch through gh and git, and the hc terminal list; writes nothing and removes no worktree or branch",
  },
  seeAlso: ["session close", "session check"],
};
