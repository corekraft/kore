import type { CommandHelp } from "../runtime/index.js";

export const mergeHelp: CommandHelp = {
  purpose:
    "Squash-merges a PR's head commit on GitHub, but only after it re-runs the precheck and every enforced result passes on that same commit. It is the one merge a judge pane may run, and it refuses a head that moved after the verdict. It also reads the head's approvals and send-backs on GitHub: it refuses a head with no judge approval or owner approval, and a head the judge sent back after its newest approval, naming the send-back, and otherwise it names the approval it merges on. An unreadable list of reviews and comments refuses the merge. With the loop-merge-charter-guard flag on in the local overlay and the judge-charter-review rule in enforce, the precheck and the merge both refuse a change to a file the owner charter protects (ADR 0215), naming the file, until the owner approves that head with an APPROVED review or an untagged comment with the line `approve charter` that names `head <sha>`. While the rule is in audit, both only list such a change as audited. A failing audit gate is logged and never blocks the merge.",
  when: "For the judge, as the last step on a passing origin PR, after judge approve. For another repository, pass the same --repo to judge approve and to judge merge.",
  whenNot:
    "When the precheck does not pass, send the change back with judge send-back. For another repository, pass the same --repo to judge send-back, or fix what is reported in that repository and rerun judge merge with --repo. When the PR is behind main the command refuses it and names the next step. Do not run gh pr merge by hand: a role-bound pane is refused it.",
  flags: {
    reviewer:
      "A login, or several separated by commas, whose principles-review verdicts count; it replaces the reviewerLogins of .claude/harness.json, and without it those logins, else the repository owner's, are used.",
    repo: "The owner/name of the repository whose PR is merged, such as corekraft/undercurrent; without it, the main checkout's origin repository is merged. A repository other than origin runs the precheck in app mode, which needs its full run green for the head, or its full workflow absent and its check green.",
  },
  operand: "The pull request number, a positive whole number.",
  examples: [
    {
      command: "harness judge merge 942",
      shows:
        "PR 942 squash-merged at its verified head on the approval it names; a failing audit gate is listed as logged and does not block",
    },
    {
      command: "harness judge merge 942 --json",
      shows:
        "the same result as one JSON object: pr, merged, head, approval (kind, by, at), and any audited or unverified items",
    },
    {
      command: "harness judge merge 5 --repo corekraft/undercurrent",
      shows:
        "PR 5 of corekraft/undercurrent squash-merged at its verified head, after its full run is green for that head",
    },
  ],
  exits: [
    { code: 0, meaning: "squash-merged at the verified head" },
    {
      code: 1,
      meaning:
        "not merged: the precheck did not pass, the PR is behind main, gh refused the merge, the verdict could not be recorded, or the guardrail inventory is unreadable; stderr names the next step",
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
      "re-runs the precheck and appends its precheck, guard.audit and guard.pass events to the shared ledger, as judge precheck does (the judge-charter-review and judge-loop-challenge results included), except that with --repo naming another repository (app mode) it appends nothing; then squash-merges the PR on GitHub with the verified head as the match-head-commit, so a head that moved is refused; nothing else changes",
  },
  seeAlso: ["judge precheck", "judge approve", "judge send-back"],
};

export const sendBackHelp: CommandHelp = {
  purpose:
    "Returns a change to its writer: posts the reason as a comment on the PR, where the orchestrator reads its queue, and records a send-back event with its category at the shared ledger, for origin only. It merges and approves nothing.",
  when: "For the judge, when the precheck fails or the change should not merge, with a reason the writer can act on.",
  whenNot:
    "When the change passes, approve and merge it instead. A pane that is not the judge reports to the judge, which sends the change back.",
  flags: {
    reason:
      "The reason the writer reads, one or more sentences; it is trimmed and must not be empty. Give it with --reason or with --reason-file, not both.",
    "reason-file":
      "A file to read the reason from, by path; giving it together with --reason is refused.",
    category:
      "The category the send-back counts under, one of: declaration, pattern-mismatch, failed-check, conflict, missing-proof, rule-break, scope, wrong-statement, other.",
    repo: "The owner/name of the repository whose PR is sent back, such as corekraft/undercurrent; without it, the main checkout's origin repository is named. For another repository (app mode) the reason is posted on that PR and no send-back event is recorded.",
  },
  operand: "The pull request number, a positive whole number.",
  examples: [
    {
      command:
        'harness judge send-back 942 --reason "The body declares no safety pattern." --category declaration',
      shows:
        "PR 942 sent back: the reason is posted on the PR and its send-back is recorded under declaration",
    },
    {
      command:
        "harness judge send-back 942 --reason-file reason.md --category failed-check",
      shows: "the same, with the reason read from reason.md",
    },
    {
      command:
        'harness judge send-back 5 --reason "The full run is red." --category failed-check --repo corekraft/undercurrent',
      shows:
        "PR 5 of corekraft/undercurrent sent back: the reason is posted on that PR, and no send-back event is recorded",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the reason is on the PR, and the send-back is recorded for origin only",
    },
    {
      code: 1,
      meaning:
        "refused: no reason, both reason flags given, a missing or unknown category, gh could not post the comment, or the ledger rejected the event; stderr names the fix",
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
      "posts one comment on the PR with the reason, signed with the pane's sender line, unless the same reason is already on that head and no judge approval of that head is newer than that comment, in which case it posts again; then appends one send-back event to the shared ledger, unless the newest send-back on the PR already has this reason and category or --repo names another repository (app mode), where no event is appended; nothing is merged or approved",
  },
  seeAlso: ["judge precheck", "judge merge", "queue escalate"],
};
