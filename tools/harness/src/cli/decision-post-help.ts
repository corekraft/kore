// The help record of `decision post` (ADR 0191, #2251). It sits beside the command file, which attaches
// it, so no command file outgrows its size budget.
import type { CommandHelp } from "../runtime/index.js";

export const postHelp: CommandHelp = {
  purpose:
    "Files a decision brief as a shape:decision issue: a brief read from stdin is checked by the brief parser, then posted as the issue's body under a sender line that names the writing session and a writer marker that names its model, both read from the spawn environment (KORE_ROLE, KORE_AGENT and KORE_MODEL), never from the text. The title is Decision: and the question. Then decision.brief-posted is appended to the ledger with the issue number, the category and the writer's role, session and model.",
  when: "When a researcher has written a decision brief (the form's seven answers, with the two-way-door tests) and it must be put to a challenger and the owner.",
  whenNot:
    "When the brief is incomplete: the command names each missing field and files nothing, so fix the field and rerun. When the session was not spawned with harness session spawn, so it has no recorded model or role: post from a spawned session, since the brief could not name who wrote it. A verdict is posted by a challenger, not by this command's brief operand.",
  flags: {},
  operand:
    "The kind of post: brief, the only kind this command files. Any other operand is refused with the usage line.",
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
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the brief is filed and its event recorded; its issue number and URL are printed, or the one object under --json",
    },
    {
      code: 1,
      meaning:
        "refused with nothing filed or recorded: the brief is incomplete (each missing field is named), the session has no role, name or recorded model, the model is not a model name, the body carries a guardrail approval line, the ledger cannot be opened, or GitHub fails. When the issue was filed but its event was not recorded, the message gives the URL and says not to file it again",
    },
    { code: 2, meaning: "the operand is missing or is not brief" },
  ],
  effects: {
    kind: "mutates",
    detail:
      "creates one GitHub issue, labelled shape:decision, in the checkout's repository; then appends one decision.brief-posted event to the ledger. The ledger is append-only and written only here.",
  },
  seeAlso: ["decision ask", "decision make"],
};
