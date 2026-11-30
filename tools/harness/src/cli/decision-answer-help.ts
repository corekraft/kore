// The help record of `decision answer` (plan 18, #2256). It sits beside the command file, which
// attaches it, so no command file outgrows its size budget.
import type { CommandHelp } from "../runtime/index.js";

export const decisionAnswerHelp: CommandHelp = {
  purpose:
    "Acts on the owner's latest reply on each open shape:decision issue. An approve closes the decision on its recommendation, and an option X closes it on that option; each close posts one comment under the sender line first, naming the outcome, the open issues it transitively unblocks, and the ones now directly ready. Any other reply is reported as not handled yet and closes nothing. A decision whose answer is already on the issue closes with no new comment, so a rerun posts nothing twice, unless the owner has replied since that answer: that reply is read afresh. A reply that names an option the brief does not have is refused, and exits 1.",
  when: "When the owner has replied to an open decision and the reply should close it: run it from the terminal to act on the replies now.",
  whenNot:
    "When you want to see what a reply would do without closing anything: run it with --dry-run. A decision the owner has not answered is left open, and the advisor's own decisions are made with decision make, not answered here.",
  flags: {
    "dry-run":
      "decide and print each answer as it would act, posting no comment and closing no issue",
  },
  examples: [
    {
      command: "harness decision answer --dry-run",
      shows:
        "one line per answered decision: a would-close with the comment it would post, or a not-handled reply; a refused reply goes to stderr",
    },
    {
      command: "harness decision answer --dry-run --json",
      shows:
        "the answers as one object: dryRun true, each answer with its outcome, comment, dependents and ready issues, and skipped, the count of decisions with no owner reply",
    },
    {
      command: "harness decision answer",
      shows:
        "Closed #2264 with the URL of the comment that names the outcome, for each decision the owner approved or answered with an option",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "every answer was handled: each approved or option-answered decision is closed, and each other reply is listed as not handled yet; a run with no reply to act on says so",
    },
    {
      code: 1,
      meaning:
        "a reply is refused (an option the brief does not have, or an environment that cannot sign the comment), or a gh read or close fails; a refusal closes nothing, and the other decisions are still answered; a failed close stops the run, and rerunning closes the issue without a new comment",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "posts one sender-lined comment and closes each approved or option-answered open shape:decision issue; with --dry-run it writes nothing. It reads the repository's name, the open issues and each decision's comments from GitHub, and reads no ledger.",
  },
  seeAlso: ["decision post", "decision two-way-digest"],
};
