import type { CommandHelp } from "../runtime/index.js";

export const releaseChecksHelp: CommandHelp = {
  purpose:
    "Starts the checks of an open release pull request by closing it, reopening it and reading it again. It refuses, and changes nothing, unless the judge-release-proof flag is on in the local overlay, the release content proof passes, none of the checks check, scan and integration exists on the head, no release run on main is active, and gh runs as a factory identity or the host login, not GITHUB_TOKEN. Once every refusal passes, it closes the pull request, reopens it, and reads it again. It exits 1 on a head that moved, a failed close or a failed reopen, and names the command that reopens the pull request. It is the fallback for the job release-checks of the release workflow, which starts the same checks on its own. The release flow is [Land a release pull request through the judge gates](https://github.com/corekraft/kore/issues/3837), and its decision is [A release pull request lands through the judge on a release content proof](docs/domains/factory/decisions/0235-a-release-pull-request-lands-through-the-judge-on-a-release-content-proof.md).",
  when: "When a release pull request, one with the head release-please--branches--main, has passed harness judge release-proof and has no checks on its head yet. As the fallback: use it only when the job release-checks of the release workflow did not start those checks, and read that job's run first.",
  whenNot:
    "For any other pull request, or one whose release content proof fails, or one that already has checks on its head. It never merges, never passes --admin, and never changes a workflow, a ruleset or a charter.",
  flags: {},
  operand: "The release pull request number, a positive whole number.",
  examples: [
    {
      command: "harness queue release-checks 3802",
      shows:
        "the first refusal that applies to PR 3802, or the close and reopen of PR 3802 when every refusal passes",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the pull request was closed and reopened at the proven head, and reading it again shows it open there",
    },
    {
      code: 1,
      meaning:
        "a refusal applies, the head moved, or the close or the reopen failed; stderr names the fix",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads the pull request, its checks, the release proof and the active release runs through gh and gh api; when every refusal passes, closes and reopens the pull request with gh pr close and gh pr reopen",
  },
  seeAlso: ["judge release-proof", "judge merge"],
};
