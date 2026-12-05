import { MARKER_AUTHORS_HELP } from "../marker-author/index.js";
import type { CommandHelp } from "../runtime/index.js";

export const decisionAnswerHelp: CommandHelp = {
  purpose: `Acts on the owner's latest reply on each open shape:decision issue, counting only replies the owner's login wrote: a reply by another account, or one whose author cannot be read, acts on nothing. An approve closes the decision on its recommendation, or, when a reading on the issue names an option, on that option; an option X closes it on that option, where X is the letter the brief's option opens with, (b) or B:, or the option's label before its colon; each close posts one comment under the sender line first (none when its answer is already on the issue), naming the outcome, the open issues it transitively unblocks, and the ones now directly ready. A reject closes the decision as not planned: its comment says the open issues that transitively wait on it are affected, not unblocked, and names the ones that wait on it directly as sent to triage. Each of those direct dependents gets one notice naming the rejected decision, the needs-triage label, and ready-for-agent removed, so the researcher re-plans it and no writer builds on the rejected decision. A hold makes the decision a one-way wait: it gets the decision:one-way-wait label and a comment, under the sender line, that says it will not take its default; it stays open. A question pauses the decision's default: it gets the decision:paused label, with no comment, and the owner's next reply that is not a question removes that label. Any other reply (approve all, or free text with no reading after it while decision-free-text-readback is off) closes nothing: it is reported as not handled yet, and on a paused decision it also lifts the pause. Free text closes nothing by itself. With decision-free-text-readback on, a free-text reply with no reading after it starts one researcher (session spawn, role researcher, not waited for), once per reply, to read it back; on a paused decision the pause is lifted first, since the owner's reply is not a question, and a --dry-run names that spawn and starts nothing. A rerun finds that researcher by its session name, open or closed: it reports it already spawned and starts no second researcher. A researcher that closed without posting a reading is named as closed without one, so the lead can act. The researcher's reading (decision post reading) then closes a two-way decision on the option it names with read as option <X>, and a one-way decision closes only once an untagged approve follows that reading; on a paused one-way decision that reading also lifts the pause, since the owner's reply is not a question. Which decisions are two-way is read from the local overlay's decision-two-way-check flag: with it off, the default, every decision is one-way, and a malformed overlay exits 1 before anything closes. The reading rules act only with decision-free-text-readback on: with it off, the default, an approve closes on the recommendation and free text with a reading is not handled yet, as on main. A decision whose answer is already on the issue closes with no new comment, so a rerun posts nothing twice, unless the owner has replied since that answer: that reply is read afresh. An answer already on the issue is replayed only when the owner's latest reply on the decision agrees with it (an approve or option for an approve, a reject for a reject, or a free-text reply with its reading); otherwise nothing is replayed: the recorded answer is refused, nothing closes, and the refusal names decision approve-all or a new owner reply. A reply that names an option the brief does not have is refused, and exits 1. So is a reading that names no option, or an option the brief does not have, when an approve or a two-way free-text reply would close on it: nothing closes, and the refusal lists the brief's options. With decision-brief-dedupe on in the local overlay (off by default), a brief with no verdict of its own, or whose text is not that of the latest round once two challenger rounds are spent, is routed by the latest challenger round, counted across the briefs it supersedes. With the local overlay's decision-unreadable-verdict flag on (off by default, ADR 0219), a challenger verdict comment that carries the verdict marker but cannot be read counts as doubt, and routes its brief to the owner while decision-charter-matcher is on. ${MARKER_AUTHORS_HELP}`,
  when: "When the owner has replied to an open decision and the reply should act on it: run it from the terminal to act on the replies now. A hold labels the decision a one-way wait, and a question pauses its default; an approve, option or reject closes it.",
  whenNot:
    "When you want to see what a reply would do without closing anything: run it with --dry-run. A decision the owner has not answered is left open, and the advisor's own decisions are made with decision make, not answered here.",
  flags: {
    "dry-run":
      "decide and print each answer as it would act, posting no comment, closing no issue and setting no label",
  },
  examples: [
    {
      command: "harness decision answer --dry-run",
      shows:
        "one line per answered decision: a would-close with the comment it would post, naming decision:paused as would be removed when it lifts a pause and, for a reject, the triage labels its dependents would get; a Would label line for a hold or question naming the labels it would add and remove (a hold with the comment it would post), or a not-handled reply; a refused reply goes to stderr",
    },
    {
      command: "harness decision answer --dry-run --json",
      shows:
        "the answers as one object: dryRun true, each answer with its outcome, comment, dependents, ready and triaged issues, and the labels it removes (decision:paused when it lifts a pause) with the triage labels a reject gives each triaged issue (triageAdd, triageRemove); or for a hold or question the labels it would add and remove, with the comment a hold would post and, when a reply lifts a paused decision's pause, its note, and skipped, the count of decisions with no owner reply",
    },
    {
      command: "harness decision answer",
      shows:
        "Closed #2264 with the URL of the comment that names the outcome, for each decision the owner approved or answered with an option; a rejected decision reads Closed #N as not planned, and a paused decision's close names decision:paused as removed, as in Closed #N (decision:paused removed)",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "every answer was handled: each approved, option-answered or rejected decision is closed, each hold or question is labelled, and each other reply is listed as not handled yet (a paused decision's pause is lifted and listed with that reply); a free-text reply with no reading starts its researcher, listed as spawned, or as already spawned on a rerun; a run with no reply to act on says so",
    },
    {
      code: 1,
      meaning:
        "a reply is refused (an option the brief does not have, a reading that names no option or one the brief does not have, or an environment that cannot sign the comment), a recorded answer that no owner reply matches is refused naming decision approve-all, the owner's login cannot be read,the local overlay's decision-two-way-check flag is malformed, or its decision-free-text-readback flag is malformed (the run stops before anything is closed or labelled), or a gh read, comment, label or close fails, or a researcher session cannot be spawned; a refusal closes nothing, and the other decisions are still answered; a failed step stops the run before the close, and rerunning finishes the rest without posting anything twice",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "An approve, option or reject closes the open shape:decision issue, a reject as not planned, after one sender-lined comment (none when an answer is already on the issue). An approve after a reading closes on the option the reading names, and a refused reply or reading closes nothing; with decision-free-text-readback off a reading changes nothing, as on main. A hold posts its comment and adds decision:one-way-wait, a question adds decision:paused, and a non-question reply removes decision:paused. Before a hold or question adds a label, it reads the repository's labels with gh label list and creates each label the repository lacks, with its description and colour. A reject posts the decision's comment, then for each direct open dependent that lacks it a notice comment, the needs-triage label, and ready-for-agent removed (one label edit, before the close), and closes the decision as not planned. Each dependent is read first, so a notice or label already there is not repeated. With decision-free-text-readback on, a free-text reply with no reading starts one researcher through session spawn, after lifting a paused decision's pause; a rerun reads the session registry for that researcher's record and starts no second one, open or closed. With --dry-run it writes nothing. It reads the local overlay's decision-two-way-check and decision-free-text-readback flags, the repository's name, its labels when a hold or question adds one, the open issues, each decision's comments, and each rejected decision's direct dependents from GitHub, reads the session registry for a free-text reply's researcher, and reads no ledger.",
  },
  seeAlso: ["decision post", "decision two-way-digest"],
};
