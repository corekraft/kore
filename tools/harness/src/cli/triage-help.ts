import type { CommandHelp } from "../runtime/index.js";

export const triageRunHelp: CommandHelp = {
  purpose:
    "Triages every open needs-triage issue while the local overlay's loop-triage flag is on (ADR 0215). It reads no meaning into prose. An issue whose title or body matches one of the decision matcher's reserved categories (ADR 0120) goes to ready-for-human. Otherwise an issue with exactly one shape label (or a **Shape:** line) and exactly one product label goes to ready-for-agent. An issue a rejected decision sent back to triage, and any other issue, keeps needs-triage and gets a comment that says why. Numbers on a `Blocked by: #n` line become native blocked-by edges before any label moves. Each issue it changes or leaves gets one comment under the sender line; a rerun posts no comment twice.",
  when: "The kore-agents timer runs it once an hour. Run it by hand after adding the labels a left issue lacked.",
  whenNot:
    "To triage one issue by judgment: set its labels with gh. To route a decision of your own: use decision make.",
  flags: {},
  examples: [
    {
      command: "harness triage run",
      shows:
        "one line per needs-triage issue with its outcome and the reason, or one line that the flag is off",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the flag is off and nothing ran, or every listed issue was moved or left with its reason",
    },
    {
      code: 1,
      meaning:
        "the overlay, the sender or the issue list could not be read (nothing changed), or at least one issue failed and keeps its labels; the others were still triaged",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "Adds blocked-by edges, posts issue comments and changes labels on GitHub. Nothing is read from or written to GitHub when loop-triage is off.",
  },
  seeAlso: ["decision make", "flag activate"],
};
