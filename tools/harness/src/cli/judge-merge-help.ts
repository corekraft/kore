import type { CommandHelp } from "../runtime/index.js";

export const mergeHelp: CommandHelp = {
  purpose:
    "Squash-merges a PR's head commit on GitHub, but only after it re-runs the precheck and every enforced result passes on that same commit. It is the one merge a judge pane may run, and it refuses a head that moved after the verdict. It also reads the head's approvals and send-backs on GitHub: it refuses a head with no judge approval or owner approval, and a head the judge sent back after its newest approval, naming the send-back, and otherwise it names the approval it merges on. An unreadable list of reviews and comments refuses the merge. With the verdict-carry flag on in the local overlay, a judge approval given on an earlier head carries onto the current head, and so does a judge send-back of an earlier head, when git proves that the change since then is only a clean merge of origin/main; the approval then names the head it carried from, and a send-back still stands on the head it carried to. A bare owner review never carries. Principles-review and challenger verdicts of an earlier head carry the same way, so a later finding or disagreement on any carried head blocks. With the verdict-carry flag on, git first fetches main and the head from GitHub, and a failed fetch carries nothing. With the flag off, nothing moves: each approval and send-back stays on the head it names, and each carry the flag would make is reported as would carry. Either way the command prints each carry as a carry line, and under --json as carries, with the approval's carriedFrom. With the loop-merge-charter-guard flag on in the local overlay and the judge-charter-review rule in enforce, the precheck and the merge both refuse a change to a file the owner charter protects (ADR 0215), naming the file, until the owner approves that head with an APPROVED review or an untagged comment with the line `approve charter` that names `head <sha>`. While the rule is in audit, both only list such a change as audited. A failing audit gate is logged and never blocks the merge. With the judge-release-proof flag on in the main checkout's local overlay, a release pull request (head release-please--branches--main), whatever safety pattern it declares, merges only when the release content proof passes, check, scan and integration succeeded on its head, no release.yaml run on main is active and its label autorelease: pending is on. The command then removes the label, merges the pinned head, proves the merged pull request again and puts the label back. A failed merge call that left the pull request unmerged also puts it back. When the second proof fails or cannot run, the label stays off and the command says merged, not released. Run again on a release pull request that is already merged, it changes nothing and points to the recovery steps. The decision \"A release pull request lands through the judge on a release content proof\" (docs/domains/factory/decisions/0235-a-release-pull-request-lands-through-the-judge-on-a-release-content-proof.md) holds the recovery steps. With the judge-close-tickets flag on in the local overlay, it reads the tickets the PR closes with a closing keyword, not Refs, before it merges, and once the merge lands it closes each one that is open, in the repository the reference names. A ticket that is the Idea line's own idea stays open and names `harness outcome record`, because an idea closes only when its outcome is recorded. A ticket that gh cannot close is named on stderr with the `gh issue close` command that closes it, and the merge still exits 0. An Idea line that names an idea it cannot read refuses the merge before it merges. With the judge-role-check flag on in the local overlay, it merges only for a session launched as a judge. With that flag off, the check refuses no role: it writes what it would say to stderr and to the ledger. With that flag on or off, it refuses outside a checkout. With that flag on, macOS is not supported until a source with clear boundaries is proven.",
  when: "For the judge, as the last step on a passing origin PR, after judge approve. For another repository, pass the same --repo to judge approve and to judge merge.",
  whenNot:
    "When the precheck does not pass, send the change back with judge send-back. For another repository, pass the same --repo to judge send-back, or fix what is reported in that repository and rerun judge merge with --repo. When the PR is behind main the command refuses it and names the next step, except for a release pull request under judge-release-proof, whose branch nobody updates. Do not run gh pr merge by hand: a role-bound pane is refused it.",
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
        "not merged: the precheck did not pass, the PR is behind main, gh refused the merge, the verdict could not be recorded, the guardrail inventory is unreadable, no judge or owner approval on the head, a judge send-back that stands on the head, or reviews or comments that cannot be read; for a release pull request, also a failed release content proof, a missing check, scan or integration, an active release run, an absent label or a failed label write. A release pull request can also be merged and not released, with its label left off; stderr names the next step",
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
      "re-runs the precheck and appends its precheck, guard.audit and guard.pass events to the shared ledger, as judge precheck does (the judge-charter-review and judge-loop-challenge results included, and in enforce the judge-upstream-gate pass), except that with --repo naming another repository (app mode) it appends nothing; then squash-merges the PR on GitHub with the verified head as the match-head-commit, so a head that moved is refused; for a release pull request with judge-release-proof on, it also removes the label autorelease: pending before the merge and puts it back after, with gh pr edit; it also reads the carries in both verdict-carry states, with gh and git, and with the flag off moves nothing; nothing else changes",
  },
  seeAlso: ["judge precheck", "judge approve", "judge send-back"],
};
