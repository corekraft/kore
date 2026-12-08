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
        "not merged: the precheck did not pass, the PR is behind main, gh refused the merge, the verdict could not be recorded, the guardrail inventory is unreadable, no judge or owner approval on the head, a judge send-back that stands on the head, or reviews or comments that cannot be read; stderr names the next step",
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
