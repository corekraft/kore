import { MARKER_AUTHORS_HELP } from "../marker-author/index.js";
import type { CommandHelp } from "../runtime/index.js";

export const triageRunHelp: CommandHelp = {
  purpose: `Triages every open needs-triage issue while the local overlay's loop-triage flag is on (ADR 0215). The command itself reads no meaning into prose. With decision-charter-matcher off in the local overlay, an issue whose title or body matches one of the decision matcher's reserved categories (ADR 0120) goes to ready-for-human; with it on, a hard limit (ADR 0215) or a secret path does. Otherwise an issue with exactly one shape label (or a **Shape:** line) and exactly one product label goes to ready-for-agent. An issue that lacks a shape or a product label, and is neither held, rejected nor matched as above, gets one read-only reader session, triage-issue<n>, which proposes both; the run does not wait for it. A later run adds only the missing labels and gives the session's reason, or refuses a label that does not exist, more than one shape or an unreadable report, and keeps needs-triage. Once a session's report is read, the run ends its terminal only when the run is in the terminal that created it; otherwise, as in the timer's run, it leaves the terminal and names it on stderr. A session that wrote no report keeps its terminal. No second session starts for that issue, unless the first never started. A session with no report after 2 hours counts as no proposal. An issue a rejected decision sent back to triage, and any other issue, keeps needs-triage and gets a comment that says why. Numbers on a \`Blocked by: #n\` line become native blocked-by edges before any label moves. Each issue it changes or leaves gets one comment under the sender line; a rerun posts no comment twice. Before an issue goes to ready-for-human its owner decision page state is read. With the local overlay's owner-page-gate flag on or off, triage reports an issue's page state on stderr and records it as a decision.page-warned event, and it never holds ready-for-human back: the gate stands at the inbox and at decision ask, where the question reaches the owner ([The owner page gate exempts a default hold label, records a charter review as an open gap, and leaves triage reporting only](../../docs/decisions/0232-the-owner-page-gate-exempts-a-default-hold-label-records-a-charter-review-as-an-open-gap-and-leaves-triage-reporting-only.md)). ${MARKER_AUTHORS_HELP}`,
  when: "The kore-agents timer runs it once an hour. Run it by hand after adding the labels a left issue lacked.",
  whenNot:
    "To triage one issue by judgment: set its labels with gh. To route a decision of your own: use decision make.",
  flags: {},
  examples: [
    {
      command: "harness triage run",
      shows:
        "one line per needs-triage issue with its outcome (including pending) and the reason, or one line that the flag is off",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the flag is off and nothing ran, or every listed issue was moved, left with its reason or is waiting for its session",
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
      "Starts reader sessions, ends those that reported and that this terminal created, adds blocked-by edges, posts issue comments and changes labels on GitHub. For each issue it sends to ready-for-human whose owner decision page is not current, it appends a decision.page-warned event to the ledger. Nothing is read or written, and no session starts, when loop-triage is off.",
  },
  seeAlso: ["decision make", "flag activate"],
};
