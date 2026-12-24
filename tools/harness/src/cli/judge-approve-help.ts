import type { CommandHelp } from "../runtime/index.js";

export const approveHelp: CommandHelp = {
  purpose:
    "Approves a PR's verified head as the judge pane's own GitHub identity, and only when the precheck passes on that head. It re-runs the precheck first, refuses a head that moved since the verdict and a PR this identity wrote, and posts nothing twice; a head the judge sent back gets a new approval from the judge when the judge approves it again, a new judgment that clears that send-back. With the verdict-carry flag on in the local overlay, a judge approval carried onto this head counts as one on it, so nothing is posted again; with the flag off, only an approval given on this head counts. With the verdict-carry flag on, git first fetches main and the head from GitHub, and a failed fetch carries nothing. With the loop-merge-charter-guard flag on in the local overlay, it also refuses a change to a file the owner charter protects (ADR 0215) until the owner has approved that head, once the judge-charter-review rule is in enforce. A light pull request (the precheck reads it as light, with the light-path flag on in the local overlay) is approved only by a judge whose KORE_MODEL names a Sonnet model; any other model is refused, and the message names the Sonnet spawn that fixes it. With the judge-role-check flag on in the local overlay, it approves only for a session launched as a judge. With that flag off, the check refuses no role: it writes what it would say to stderr and to the ledger. With that flag on or off, it refuses outside a checkout. With that flag on, macOS is not supported until a source with clear boundaries is proven.",
  when: "For the judge, once judge precheck passes on the PR's head and before judge merge.",
  whenNot:
    "When the precheck does not pass: fix what it lists, or return the change with judge send-back. Only the judge pane runs it; the judge's role list names it.",
  flags: {
    reviewer:
      "A login, or several separated by commas, whose principles-review verdicts count; it replaces the reviewerLogins of .claude/harness.json, and without it those logins, else the repository owner's, are used.",
    repo: "The owner/name of the repository whose PR is approved, such as corekraft/undercurrent; without it, the main checkout's origin repository is used. A repository other than origin runs the precheck in app mode and appends nothing to the ledger.",
  },
  operand: "The pull request number, a positive whole number.",
  examples: [
    {
      command: "harness judge approve 942",
      shows:
        "PR 942 approved at its verified head, or already approved when this identity's judge approval of that commit is newer than each send-back of it",
    },
    {
      command: "harness judge approve 942 --json",
      shows:
        "the same result as one JSON object: pr, approved, head and already",
    },
    {
      command: "harness judge approve 5 --repo corekraft/undercurrent",
      shows:
        "PR 5 of corekraft/undercurrent approved at its verified head, in app mode",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "approved at the verified head, or already approved by this identity on it, with no send-back of the head newer than that approval",
    },
    {
      code: 1,
      meaning:
        "not approved: the precheck did not pass, the head moved, the PR is this identity's own, gh could not report the login or post the review, the owner's login cannot be read, the reviews and comments cannot be read, or a light pull request is approved from a judge whose KORE_MODEL is not a Sonnet model; stderr names the fix",
    },
    {
      code: 2,
      meaning:
        "a usage error: a flag the command does not declare, a second operand, or a flag with no value",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "re-runs the precheck and appends its precheck, guard.audit and guard.pass events to the shared ledger, as judge precheck does (the judge-charter-review and judge-loop-challenge results included, and in enforce the judge-upstream-gate pass), and nothing at all with --repo naming another repository; then posts one approving review on the PR, signed with the pane's sender line, unless this identity's judge approval of the verified head is newer than each send-back of that head; nothing else changes",
  },
  seeAlso: ["judge precheck", "judge merge", "judge send-back"],
};
