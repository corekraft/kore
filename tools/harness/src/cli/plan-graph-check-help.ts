import type { CommandHelp } from "../runtime/index.js";

/** The help record of `plan graph-check`; the command reads it from here, so the usage text and the code stay in step. */
export const graphCheckHelp: CommandHelp = {
  purpose:
    "Checks one feature's work graph (ADR 0192): a parent issue, its sub-issues, and every issue they are blocked by. It prints the critical path and its depth, each cycle, and every finding: a decision without a usable brief, an owner action with dependents, a ticket without a shape, an activation without a live-proof blocker, two unblocked tickets that share a file with no edge, and a cross-product build edge. It reads GitHub and changes nothing.",
  when: "Before a feature's issues are filed or edited, to check its whole chain. With --from, check a draft graph before anything is filed, with no GitHub read.",
  whenNot:
    "To list what is ready to start in a lane, use queue lanes-ready. A cycle or a finding fails the check, so fix each one and check again; this command never edits an issue.",
  flags: {
    from: 'Checks a draft graph in this JSON file instead of a feature on GitHub, with no GitHub call. The file is {"nodes": [...]}: each node is an issue with its number, state ("open" or "closed"), labels, body, and blockedBy, the numbers it is blocked by, which are its edges. labels, body and blockedBy may be left out. A relative path is read from the working directory. Cannot be given with a feature.',
  },
  operand:
    "The parent issue of the feature, such as 2154. Its sub-issues are read, and every issue they are blocked by. Leave it out with --from.",
  examples: [
    {
      command: "harness plan graph-check 2154",
      shows:
        "the critical path and its depth, then each cycle and finding on its own line with its fix; No findings when the feature is clean",
    },
    {
      command: "harness plan graph-check 2154 --json",
      shows:
        "one JSON object with the feature, its criticalPath (depth, tickets and proofTail, or null), the cycles and the findings",
    },
    {
      command: "harness plan graph-check --from draft.json",
      shows:
        "the same report for the draft graph, with no GitHub read; the feature is null under --json",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the feature is clean: no cycle and no finding. The critical path is printed, since it is information",
    },
    {
      code: 1,
      meaning:
        "a cycle or a finding was reported, or GitHub, the draft file or the graph could not be read or built; stderr names what to fix, and under --json it is also an error object",
    },
    {
      code: 2,
      meaning: "a flag the command does not declare",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the feature's issues and their blocked-by links with gh api GET calls, and the repository name with gh repo view. With --from it reads only the draft file. It writes nothing: no GitHub write, no bd write, no file",
  },
  seeAlso: ["queue lanes-ready"],
};
