import type { CommandHelp } from "../runtime/index.js";

/** The help record of `plan graph-check`; the command reads it from here, so the usage text and the code stay in step. */
export const graphCheckHelp: CommandHelp = {
  purpose:
    "Checks one feature's work graph (ADR 0192): a parent issue, its sub-issues, and every issue they are blocked by. With --all, it checks the whole open graph instead: every open issue on GitHub, as one graph. It prints the critical path and its depth, each cycle, and every finding: a decision without a usable brief, an owner action with dependents, a ticket without a shape (the shape rule skips open issues labelled spec, which stay graph nodes that every other rule still applies to), an activation without a live-proof blocker, two unblocked tickets that share a file with no edge, and a cross-product build edge. It reads GitHub and changes nothing.",
  when: "Before a feature's issues are filed or edited, to check its whole chain. With --from, check a draft graph before anything is filed, with no GitHub read. With --all, check every open issue at once, as the audit-mode guardrail graph-check-whole reports it.",
  whenNot:
    "To list what is ready to start in a lane, use queue lanes-ready. A cycle or a finding fails the check, so fix each one and check again (with --all, only once graph-check-whole enforces); this command never edits an issue.",
  flags: {
    from: 'Checks a draft graph in this JSON file instead of a feature on GitHub, with no GitHub call. The file is {"nodes": [...]}: each node is an issue with its number, state ("open" or "closed"), labels, body, and blockedBy, the numbers it is blocked by, which are its edges. labels, body and blockedBy may be left out. A relative path is read from the working directory. Cannot be given with a feature or with --all.',
    all: "Checks every open issue on GitHub as one graph, instead of a feature. Its mode is the guardrail graph-check-whole in .claude/guardrails.yaml. Until that rule is listed there, the mode is audit: it reports every cycle, finding and legacy count and exits 0 whatever it finds; unshaped open tickets are listed as a legacy count, not failed. In enforce it exits 1 on any of them. Cannot be given with a feature or with --from.",
    label:
      "Checks the open issues that carry this label, and every issue they are blocked by (open or closed), as one graph, instead of a feature. The checks and the measure are those a feature gets. It cannot be given with a feature, --from or --all.",
    measure:
      "Adds the trial measurement (plan 18 Step 3) for a feature or a label: its chain depth (the critical path's tickets), its parallel items (open, unblocked, unassigned contracts and implementations) and its live gates (the live-proof and owner-action tickets on the critical path). It prints after the report, and under --json it adds the measure, label and feature fields. It never sets the exit code. Needs a feature or --label; cannot be given with --all or --from.",
    baseline:
      "Compares the measure with a saved record: the file an earlier --measure --json run wrote, read from the working directory. It prints each number's before, after and change, and the trial's gate, which passes when two of three targets are met: chain depth 3 or less, parallel items 8 or more, live gates 2 or less. It needs --measure.",
  },
  operand:
    "The parent issue of the feature, such as 2154. Its sub-issues are read, and every issue they are blocked by. Leave it out with --from, --all or --label.",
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
    {
      command: "harness plan graph-check 2154 --measure --json > before.json",
      shows:
        "the report as one JSON object, with the measure (depth, parallel, liveGates and their items) and the feature and label fields; the file is the record --baseline reads back",
    },
    {
      command:
        "harness plan graph-check --label plan18-graph --measure --baseline before.json",
      shows:
        "the label's report, then the trial measure, each number against the saved before.json, and the gate over two of three targets",
    },
    {
      command: "harness plan graph-check --all",
      shows:
        "the mode, the critical path of the whole open graph, each cycle and finding with its fix, and the legacy count of unshaped open tickets; exits 0 in audit",
    },
    {
      command: "harness plan graph-check --all --json",
      shows:
        "one JSON object with the mode, criticalPath, cycles, findings and legacy (count and issues)",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the feature is clean: no cycle and no finding. The critical path is printed, since it is information. With --all, the rule is in audit, so it exits 0 whatever it finds",
    },
    {
      code: 1,
      meaning:
        "a cycle or a finding was reported, or GitHub, the draft file or the graph could not be read or built; stderr names what to fix, and under --json it is also an error object. With --all in enforce, an unshaped open ticket fails too",
    },
    {
      code: 2,
      meaning: "a flag the command does not declare",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the feature's or the label's issues and their blocked-by links with gh api GET calls, and the repository name with gh repo view. With --from it reads only the draft file. With --baseline it reads only that record file. It writes nothing: no GitHub write, no bd write, no file",
  },
  seeAlso: ["queue lanes-ready"],
};
