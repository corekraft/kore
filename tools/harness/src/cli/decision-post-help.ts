import { MARKER_AUTHORS_HELP } from "../marker-author/index.js";
import type { CommandHelp } from "../runtime/index.js";

export const postHelp: CommandHelp = {
  purpose: `Files a decision brief, posts a challenger's verdict on one, or posts a reading on a decision's issue. A brief (operand brief) read from stdin is checked by the brief parser (with decision-research-first on, its reversibility section must also carry the five lines flag, split, staged, alternative and first step, each saying what was tried and why it did not make the decision two-way, and a brief missing one is refused, naming the missing lines), then filed as a shape:decision issue under a sender line that names the writing session and a writer marker that names its model. With decision-research-first on, decision post brief refuses a brief from a session whose role is not researcher: it names the session's role and says to post the brief from a researcher spawned with harness session spawn, and nothing is filed or recorded. Every brief is also run through the ASD-STE100 check of harness ste check (ADR 0225); each finding is written to stderr as an audit warning and the brief is still filed, so a writer runs harness ste check on the brief before posting it. A verdict (operand verdict, with --issue <n>) read from stdin is checked by the verdict parser, then posted as a comment on brief <n>: its route, its two-way-door tests, its strongest counter-argument and its escalation, plus the brief's digest. Both sender line and model come from the spawn environment (KORE_ROLE, KORE_AGENT and KORE_MODEL), never from the text. Then decision.brief-posted or decision.verdict is appended to the ledger. With decision-two-way-check on, a verdict then has its brief's route checked against the verdicts on record, and decision.route-checked records that door beside the challenger's; the check is an audit and changes no route. With it on, rerunning the same verdict (the same session, the same brief digest and the same text) posts nothing: it records only the event or route that a failed run left out, and a different verdict from the same session on the same digest is refused. With decision-two-way-check off, which is the default, a verdict is posted and recorded as it is on main: no route is checked and nothing is resumed. A brief given --supersedes <n> names the earlier decision it replaces, and only with decision-supersedes on in the local overlay (off by default): with it off, the brief is refused, naming the flag, and nothing is filed or recorded. With it on, that issue must be a shape:decision issue, and decision.superseded is recorded after decision.brief-posted, so a default on that decision counts as reverted in flow ladder (#2777). With decision-brief-dedupe on in the local overlay (off by default), a brief is refused, with nothing filed, when an open shape:decision issue unblocks the same parent ticket (the first issue in its Unblocks section) and --supersedes does not name it; --supersedes then makes the new brief block every open issue the earlier one blocks and, only once all those links are in place, closes the earlier brief with a link to the new one; and a verdict is refused, with nothing posted, as a third challenger round, a round being one brief text that has verdicts, counted across the briefs it supersedes; the refusal names and links the latest round's verdict, which stands: decision inbox, decision default and decision answer route the brief by that round, so no further command is needed. An open brief that asks a different question is not to be superseded: wait until it is answered or closed, then rerun. A reading (operand reading, with --issue <n>) read from stdin is posted as one sender-lined comment on the issue named by --issue, under a model marker that names the writing session and its recorded model, and it records no ledger event. ${MARKER_AUTHORS_HELP}`,
  when: "When a researcher has written a decision brief (the form's seven answers, with the two-way-door tests) and it must be put to a challenger and the owner; or when a challenger has tested that brief and gives its verdict; or when a researcher has read an owner's reply on a decision and its reading must go on that decision's issue.",
  whenNot:
    "When the brief is incomplete: the command names each missing field and files nothing, so fix the field and rerun. When the session was not spawned with harness session spawn, so it has no recorded model or role: post from a spawned session, since the brief could not name who wrote it. With decision-research-first on, a brief from a session whose role is not researcher is refused: the refusal names that role and says to post the brief from a researcher spawned with harness session spawn, and nothing is filed or recorded. A verdict is refused, with nothing posted, when its model equals the brief's, when it comes from the brief author's session, when the sender is not a challenger, or when the brief was not filed by this command: a different challenger on another model posts it. With decision-brief-dedupe on, a second brief for a parent ticket with an open brief is refused unless --supersedes names it, and a third challenger round is refused. A reading is refused, with nothing posted, when it is empty or carries a guardrail approval line.",
  flags: {
    issue:
      "For the verdict operand: the brief's issue number, such as 2241. For the reading operand: the decision's issue number, such as 2259. Required for verdict and reading; not read for brief.",
    "outside-product":
      "For the verdict operand: the challenger was outside the product, so it tested the brief from the context map alone. Recorded on the verdict and the ledger event. Absent means false.",
    supersedes:
      "For the brief operand: the number of the earlier decision this brief replaces, such as 2189. While decision-supersedes is off in the local overlay (off by default), it is refused, naming the flag, and nothing is filed; with it on, that issue must be labelled shape:decision and GitHub must be able to read it, or nothing is filed. Once the brief is filed, decision.superseded is recorded with both issue numbers, so a default on the earlier decision counts as reverted in flow ladder (#2777). If decision.superseded is not recorded, rerun the same brief with the same --supersedes: it is found already filed, so only the missing event is recorded and the brief is not filed twice. With decision-brief-dedupe on, the earlier decision is then closed with a link to the new brief, and rerunning a brief already filed, with --supersedes, files nothing again and closes it. Refused for the verdict and reading operands, and absent means the brief supersedes none.",
  },
  operand:
    "The kind of post: brief files a decision brief; verdict posts a challenger's verdict on the brief given by --issue; reading posts a reading on the decision given by --issue. Any other operand is refused with the usage line.",
  examples: [
    {
      command: "harness decision post brief < brief.md",
      shows:
        "the brief read from brief.md is filed, and the line Filed brief issue #2600: <URL> prints, with its issue number and URL",
    },
    {
      command: "harness decision post brief --json < brief.md",
      shows: 'the new issue as one object, {"number":2600,"url":"<URL>"}',
    },
    {
      command:
        "harness decision post verdict --issue 2600 --outside-product < verdict.md",
      shows:
        "the verdict read from verdict.md is posted on brief #2600, and the line Posted verdict on brief #2600: <URL> prints, with the comment's URL",
    },
    {
      command: "harness decision post verdict --issue 2600 --json < verdict.md",
      shows:
        'with decision-two-way-check on, the verdict as one object, {"number":2600,"url":"<URL>","reused":true} when a rerun found the same verdict on the issue and posted nothing, or "reused":false when this run posted it; with decision-two-way-check off it is {"number":2600,"url":"<URL>"}, as on main',
    },
    {
      command: "harness decision post reading --issue 2259 < reading.md",
      shows:
        "the reading read from reading.md is posted on issue #2259, and the line Posted reading on issue #2259: <URL> prints, with the comment's URL",
    },
    {
      command: "harness decision post reading --issue 2259 --json < reading.md",
      shows: 'the posted comment as one object, {"number":2259,"url":"<URL>"}',
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the brief is filed or the verdict posted, and its event recorded, or the reading is posted; its issue number and URL are printed, or the one object under --json",
    },
    {
      code: 1,
      meaning:
        "refused with nothing filed, posted or recorded: the reading is empty or carries a guardrail approval line, the brief or verdict is incomplete or malformed (each missing field or section is named), the session has no role, name or recorded model, the model is not a model name, the verdict's model equals the brief's, the verdict is from the brief author's session or from a sender that is not a challenger, the brief carries no writer marker, the body carries a guardrail approval line, --supersedes is given while decision-supersedes is off (the message names the flag), the earlier decision named by --supersedes is not a shape:decision issue or GitHub cannot read it, with decision-brief-dedupe on, an open brief for the same parent ticket that --supersedes does not name, the open briefs cannot be listed, or a third challenger round, the ledger cannot be opened, the local overlay that sets decision-two-way-check cannot be read, or GitHub fails. When the issue or comment was posted but its event was not recorded, the message gives the URL and says not to post it again; with decision-brief-dedupe on, when the new brief was filed and recorded but the earlier one was not closed, the message gives the new brief's URL, and rerunning the same brief with --supersedes <n> files nothing again and closes the earlier one; with decision-two-way-check on, a verdict's route check that was not recorded gives the URL and the command that resumes it",
    },
    {
      code: 2,
      meaning:
        "the operand is missing or is not brief, verdict or reading, or --issue is missing or not an issue number where verdict or reading needs it, or --supersedes is not an issue number or is given with a verdict or a reading",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "for brief, creates one GitHub issue, labelled shape:decision, in the checkout's repository, then appends one decision.brief-posted event to the ledger; with --supersedes, it then appends one decision.superseded event, and with decision-brief-dedupe on adds the new issue as a blocker of each open issue the earlier one blocks, then closes the earlier issue with a comment; for verdict, posts one comment on the brief's issue, then appends one decision.verdict event; with decision-two-way-check on, it also appends one decision.route-checked event; for reading, posts one comment on the decision's issue through gh and writes no ledger event. The ledger is append-only and written only here.",
  },
  seeAlso: ["decision ask", "decision make"],
};
