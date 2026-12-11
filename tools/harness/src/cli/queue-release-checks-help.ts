import type { CommandHelp } from "../runtime/index.js";

export const releaseChecksHelp: CommandHelp = {
  purpose:
    "Closes an open release pull request and reopens it, so that its checks start on the head that the release content proof proved. It refuses, and changes nothing, unless the judge-release-proof flag is on in the local overlay, the release content proof passes, none of the checks check, scan and integration exists on the head, no release run on main is active, and the token gh uses is a factory identity or the host login, not GITHUB_TOKEN. After the reopen it reads the pull request again, and it exits 1 unless the pull request is open at the proven head. The release flow is [Land a release pull request through the judge gates](https://github.com/corekraft/kore/issues/3837), and its decision is [A release pull request lands through the judge on a release content proof](docs/domains/factory/decisions/0235-a-release-pull-request-lands-through-the-judge-on-a-release-content-proof.md).",
  when: "When a release pull request, one with the head release-please--branches--main, has passed harness judge release-proof and has no checks on its head yet, so that its checks must start before it can be released.",
  whenNot:
    "For any other pull request, or one whose release content proof fails, or one that already has checks on its head. It never merges, never passes --admin, and never changes a workflow, a ruleset or a charter.",
  flags: {},
  operand: "The release pull request number, a positive whole number.",
  examples: [
    {
      command: "harness queue release-checks 3802",
      shows:
        "PR 3802 closed and reopened at its proven head, or the first refusal, with nothing changed",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the pull request was closed, reopened, and is open at the proven head",
    },
    {
      code: 1,
      meaning:
        "refused before anything changed, or a close, a reopen or the read after it failed; stderr names the fix, and a failed reopen names gh pr reopen",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads the pull request, its checks, the release proof and the active release runs from GitHub; when every refusal passes, closes the pull request and reopens it with gh pr close and gh pr reopen, then reads it again with gh pr view; writes nothing else",
  },
  seeAlso: ["judge release-proof", "judge merge"],
};
