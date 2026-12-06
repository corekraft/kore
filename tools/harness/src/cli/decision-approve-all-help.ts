import { MARKER_AUTHORS_HELP } from "../marker-author/index.js";
import type { CommandHelp } from "../runtime/index.js";

export const decisionApproveAllHelp: CommandHelp = {
  purpose: `Resolves each untagged approve all the owner's login wrote on the owner-items issue (#1923) to the open decisions its decision inbox listed when that reply was written, and approves each of them. The inbox block is read as the issue body stood at the reply's time, through the body's edit history: that body is the diff of the latest edit made at or before the reply, since a diff is the whole body after its edit, and an approve all with no such edit, or whose edit holds no diff, is reported and skipped. So a decision the inbox gained after the reply is never touched, and a listed decision no longer open is skipped. An approve on a decision is the owner's approve reply at the approve all's time, so the decision's own answer rules decide the close: it is posted under the sender line, names what it unblocks and what is now ready, and closes the decision as completed. A reply the owner made on a decision after the approve all stands, and that decision is left open. A tagged approve all, a comment a session wrote, does nothing. A rerun posts nothing twice, since a decision already closed is skipped. A decision whose answer is refused is reported with its reason and left open, and does not fail the run, so a rerun finishes the rest. An approve all whose body or inbox cannot be read at its time is reported with the next step and skipped, and the others are still resolved; only the newest untagged approve all fails the run when it cannot be read. A decision one approve all closes is not read or closed again by a later approve all in the same run. ${MARKER_AUTHORS_HELP}`,
  when: "When the owner has replied approve all on #1923 to clear the decisions its inbox listed: run it from the terminal to act on that reply now. The kore-agents tick that runs decision answer and the inbox runs it too once it is wired (#2266).",
  whenNot:
    "When you want to see what an approve all would close without closing anything: run it with --dry-run. When a single decision is to be answered, reply to that decision and run decision answer; an approve all acts on the inbox as it stood when the reply was written.",
  flags: {
    "dry-run":
      "decide and print each approve as it would act, posting no comment and closing no issue",
  },
  examples: [
    {
      command: "harness decision approve-all --dry-run",
      shows:
        "the approve alls read from #1923, each with its time, the decisions its inbox listed then, the listed decisions no longer open (skipped), and one would-close line per decision it would approve, with the comment it would post",
    },
    {
      command: "harness decision approve-all --dry-run --json",
      shows:
        "one object: dryRun true, and approvals, one per untagged approve all, each with its at time, listed and closed decision numbers, the skipped count, and the answers, each with its outcome and the comment it would post",
    },
    {
      command: "harness decision approve-all",
      shows:
        "a header per approve all, Approve all at <time>: listed #... and one line per decision it closed, with the URL of the comment that names the outcome",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "every untagged approve all was resolved: each listed decision still open is approved, or left open because the owner replied after the approve all, or left open with its refusal reported because its answer is refused, or has nothing to act on; an approve all that cannot be read at its time is reported and skipped, and the others are still resolved; an issue with no untagged approve all says so",
    },
    {
      code: 1,
      meaning:
        "the owner's login cannot be read (the harness config is malformed), so nothing is read or approved; or the newest untagged approve all cannot be read at its time (the edit history does not hold the body as it stood then, or the inbox block was missing then), and the message names the fresh approve all to post; or a gh read or close failed, which stops the run at that point: rerunning finishes the rest without posting anything twice",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "Each decision approved closes its open shape:decision issue as completed, after one sender-lined comment (none when its answer is already on the issue). It reads the repository's name, the owner-items issue's body and comments, the body's whole edit history through gh api graphql, the open issues through the graph reader, and each approved decision's comments from GitHub. With --dry-run it writes nothing.",
  },
  seeAlso: ["decision answer", "decision inbox"],
};
