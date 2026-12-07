import { MARKER_AUTHORS_HELP } from "../marker-author/index.js";
import type { CommandHelp } from "../runtime/index.js";

export const askHelp: CommandHelp = {
  purpose: `Posts a reserved question to the owner: a comment under the sender line, with the needs-info label, on the idea's issue (--idea) or a plain ticket's issue (--issue), then appends decision.routed to the owner. A plain ticket's event carries its issue number and no idea. The pane's own record lets a pane waiting on the answer go unreported as stalled. The question and the action are posted and never stored in the ledger. Refused with nothing posted or recorded while the decision-advisor flag is off in the local overlay. While decision-ask-outside-product is also on in the local overlay (off by default), a brief issue with no counted outside-product verdict is refused the same way, naming decision post verdict --outside-product; a brief with one is asked with its counter-arguments quoted under the question: the outside-product verdict's first, then the in-product verdict's when it differs. Each quote opens with \`Strongest counter-argument from the <outside-product|in-product> verdict (challenger session <session>, <verdict comment URL>):\` and gives its text line by line, each line after \`> \`, a blank line as a bare \`>\`. While decision-research-first is also on in the local overlay (off by default), a brief issue that no researcher wrote, or whose reversibility section lacks one of its five lines (flag, split, staged, alternative, first step), is refused the same way, sending it back to the researcher and naming what is missing; a brief with them is asked with the five lines quoted under \`What was tried to make it reversible (researcher session <session>):\`, each line after \`> \`, above any counter-argument. While the local overlay's owner-page-gate flag is on (off by default), a question whose owner decision page is missing or stale is refused before anything is posted, and the refusal names decision page publish; one whose state cannot be read is refused and names the read that failed; with the flag off the page state is only reported on stderr and recorded as a decision.page-warned ledger event. ${MARKER_AUTHORS_HELP}`,
  when: "When a pane has a question only the owner can answer, because the router sent it to the owner or it is reserved, and the pane must wait for the answer. With decision-charter-matcher off in the local overlay, reserved means the ADR 0120 reserved list; with it on, a hard limit of ADR 0215 or a secret path. Give --issue for a plain ticket with no idea record.",
  whenNot:
    "When the advisor may decide it: use decision make. A consent prompt for a destructive command is never routed: stop and report it, since the refusal says to. Nothing is posted in those cases.",
  flags: {
    idea: "The idea the question is about, by its number or slug. Give this or --issue, not both.",
    issue:
      "A plain ticket's issue number, for a ticket with no idea record, such as 2054. Give this or --idea, not both.",
    category:
      "The category the pane declares: lowercase letters, digits and -, starting with a letter, such as naming. Required, and it must be a valid name.",
    question: "The question, as text. Give this or --question-file.",
    "question-file":
      "A path to a file holding the question, written with the Write tool; read in place of --question. Giving both is refused.",
    action:
      "What the pane would do if the answer is yes, as text. Give this or --action-file.",
    "action-file":
      "A path to a file holding the action, read in place of --action. Giving both is refused.",
    ledger:
      "The ledger file to append to, resolved from the working directory. Default: the shared ledger under the main checkout root (.kore/state/ledger.jsonl), where KORE_ROOT overrides the root.",
  },
  examples: [
    {
      command:
        'harness decision ask --idea 0042 --category scope --question "Include the legacy flow in the report?" --action "Include it and note it in the PR."',
      shows:
        "the question posted on idea 0042's issue with the needs-info label, and the line Asked the owner about idea 0042, with the comment's URL",
    },
    {
      command:
        'harness decision ask --issue 2054 --category scope --question "Include the legacy flow in the report?" --action "Include it and note it in the PR."',
      shows:
        "the question posted on plain ticket 2054's issue with the needs-info label, and the line Asked the owner about the issue at 2054's URL, with the comment's URL",
    },
    {
      command:
        "harness decision ask --idea 0042 --category scope --question-file question.md --action-file action.md --json",
      shows:
        "the posted question as one object (idea, category, issue, commentUrl and signal), with its text read from the two files",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the question is posted and recorded; its comment's URL is printed, or the result as one object under --json",
    },
    {
      code: 1,
      meaning:
        "refused with nothing recorded: the flag is off, the action is destructive, the advisor decides the question, a brief has no counted outside-product verdict while decision-ask-outside-product is on, a brief no researcher wrote or whose reversibility lacks a line while decision-research-first is on, a field is empty or malformed, a flag and its file are both given or the file is missing, unreadable or empty, the sender line cannot be written, the text carries a guardrail approval line, the idea is unknown, --idea and --issue are both given or the issue is not a number, or a GitHub call fails. Also when the question was posted but its route was not recorded; the message says not to ask again",
    },
    { code: 2, meaning: "neither --idea nor --issue is given" },
  ],
  effects: {
    kind: "mutates",
    detail:
      "adds the needs-info label to the idea's or the plain ticket's GitHub issue, posts one comment under the sender line, then appends one decision.routed event to the owner carrying the issue number, and the idea when one was given. When the owner decision page is not current, it also appends one decision.page-warned event for that issue ([Every owner decision comes as a self-contained page with intent, diagrams and options](../../docs/decisions/0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md)). The ledger is append-only.",
  },
  seeAlso: ["decision make"],
};
