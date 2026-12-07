import { MARKER_AUTHORS_HELP } from "../marker-author/index.js";
import type { CommandHelp } from "../runtime/index.js";

export const decisionDefaultHelp: CommandHelp = {
  purpose: `Takes the default on silence for each due two-way decision: an open shape:decision issue whose brief is readable and whose recommendation the owner has not answered within the brief's default date. It reads the open shape:decision issues that carry a readable brief, lists any whose brief is not readable as skipped, and decides each one through the default rule, which also reads the route the two-way check gives. Either label holds the default: a decision labelled decision:paused or paused is not due, so nothing is posted, recorded, closed or relabelled on it. It acts only when decision-default-on-silence and decision-two-way-check are both on in the local overlay. With either off it audits: it posts a sender-lined comment saying what it would default, records decision.defaulted with the audit flag, and closes and relabels nothing. With both on it posts the sender-lined comment naming the default and the issues it unblocks, records decision.defaulted, then closes the decision; a decision whose re-check fails is labelled decision:one-way-wait and gets a comment saying why, except one whose only reason is an unreadable challenger verdict comment (ADR 0219, with decision-unreadable-verdict on): that one gets the comment and no label, so removing the comment returns it to its default. It never activates a flag, merges a pull request or dispatches a workflow: a default only closes or labels the decision it is run on. With loop-owner-stop on in the main checkout's local overlay (off by default) it first reads #1923: while the owner's newest untagged hold all there is not followed by an untagged resume, it decides, posts, records and closes nothing, and says so, naming the hold. A comment with a sender line or an hc tag, or by anyone but the owner, neither sets nor lifts the hold. With decision-brief-dedupe on in the local overlay (off by default), a brief with no verdict of its own, or whose text is not that of the latest round once two challenger rounds are spent, is routed by the latest challenger round, counted across the briefs it supersedes. With the local overlay's decision-unreadable-verdict flag on (off by default, ADR 0219), a challenger verdict comment that carries the verdict marker but cannot be read counts as doubt, and routes its brief to the owner while decision-charter-matcher is on, so the brief takes no default; carried over a supersession chain under decision-brief-dedupe, that doubt reaches the superseding brief too. With the local overlay's decision-no-default-advisor flag on (off by default), a brief that names no default and that no hard limit, secret path or owner-reserved category keeps is reported as advisor and takes no action, so the lead can spawn the advisor; the owner keeps the rest. With the local overlay's decision-doubt-to-advisor flag on (off by default, ADR 0227), a brief whose door is in doubt, which the owner does not keep, is reported whatever its default date, as advisor-challenger, with the models its second challenger must not use (avoidModels in --json), and takes no default; the lead spawns the advisor and that second challenger. With the local overlay's decision-keep-money-only flag and decision-charter-matcher both on (off by default), the owner keeps a brief only for a hard limit, a secret path, the external-and-spend words, a charter file or the money screen; a no-default or doubted brief that this newly releases is reported as advisor-challenger, and the flag moves no brief while both advisor flags are off. With any of the three flags on (the local overlay's decision-default-money-screen flag, off by default, or either of the two advisor flags), the money screen (decision/money-screen.ts) reads the brief's question, recommendation, options, reversibility and tried lines together with the strongest counter-argument of each counted challenger verdict and the body of each unreadable verdict comment on the brief (those on the briefs it supersedes count only while decision-unreadable-verdict is on). On a two-way or advisor default it holds, the default is handed over as one-way instead of taken. With either advisor flag on, the screen also keeps with the owner a no-default brief whose text names money, a price, a domain or server order or a cloud bucket, or whose screened text is empty. With either advisor flag on, a no-default brief or a brief in doubt that the screen holds takes no advisor action. With any of those three flags on, a dated brief labelled decision:one-way-wait waits, with the reason that it takes no default, and posts, relabels and closes nothing. A decision handed over with decision:one-way-wait has its owner decision page state reported on stderr and recorded as a decision.page-warned event; the hold label is still added, and owner-page-gate does not stop the default here. ${MARKER_AUTHORS_HELP}`,
  when: "When the owner wants the due two-way decisions defaulted now, or wants the audit of what a default would do before turning decision-default-on-silence on.",
  whenNot:
    "When the owner has a decision to answer: that is decision answer, which closes or labels one on the owner's reply. When the owner only wants the due decisions listed without posting or closing anything: decision inbox writes them into #1923 and posts nothing.",
  flags: {
    "dry-run":
      "decides each due decision and prints what it would do, and writes nothing: no comment is posted, no issue is closed or relabelled, and no decision.defaulted is recorded. The reads are the same as a real run's.",
  },
  examples: [
    {
      command: "harness decision default --dry-run",
      shows:
        "a line that says decision-default-on-silence or decision-two-way-check is off and this run only audits, then one line per due decision saying what it would default, then the skipped decisions and a line that says nothing was written",
    },
    {
      command: "harness decision default --json",
      shows:
        "one object: dryRun false, mode act, audit or held with the reason for an audit or the owner's hold, the decisions it defaulted or would default with their reasons, and the decisions it skipped with theirs; both lists are empty when held",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "every due decision was decided and its steps ran, or, in audit, each one was audited; a skipped decision is not an error. Also when the owner's hold all stands: nothing is decided",
    },
    {
      code: 1,
      meaning:
        "refused or failed: the ledger cannot be opened, a gh read fails, the repository's name or the owner's login cannot be read, the local overlay's decision-default-on-silence or decision-two-way-check flag is malformed, loop-owner-stop is on and #1923's comments cannot be read, the main checkout cannot be found from the harness bundle's location (with loop-owner-stop on or off), or a decision's step failed. The message says what to fix, and a rerun finishes the decision without posting or recording anything twice.",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "posts one sender-lined comment on each decision it defaults or would default, records decision.defaulted in the ledger, closes each decision it acts on, and labels a decision decision:one-way-wait when its re-check fails, except a re-check that fails only on an unreadable verdict comment (ADR 0219), which posts its comment and sets no label. It records one decision.routed event, to the owner with the money-screen signal, for each decision it hands over on the money screen; a dated decision whose route is already one-way records none, before it adds the label. For each decision it hands over with decision:one-way-wait, it appends a decision.page-warned event to the ledger when that decision's page is not current. Only issue comments, issue closes and label edits reach GitHub; no flag, pull request or workflow is touched. Under --dry-run it reads the same and writes nothing.",
  },
  seeAlso: ["decision answer", "decision inbox", "decision two-way-digest"],
};
