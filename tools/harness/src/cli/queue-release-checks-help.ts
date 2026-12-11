import type { CommandHelp } from "../runtime/index.js";

export const releaseChecksHelp: CommandHelp = {
  purpose:
    "Checks whether an open release pull request may be closed and reopened to start its checks. It refuses, and changes nothing, unless the judge-release-proof flag is on in the local overlay, the release content proof passes, none of the checks check, scan and integration exists on the head, no release run on main is active, and gh runs as a factory identity or the host login, not GITHUB_TOKEN. This build does not close or reopen the pull request yet, so when every refusal passes it refuses too. The release flow is [Land a release pull request through the judge gates](https://github.com/corekraft/kore/issues/3837), and its decision is [A release pull request lands through the judge on a release content proof](docs/domains/factory/decisions/0235-a-release-pull-request-lands-through-the-judge-on-a-release-content-proof.md).",
  when: "When a release pull request, one with the head release-please--branches--main, has passed harness judge release-proof and has no checks on its head yet.",
  whenNot:
    "For any other pull request, or one whose release content proof fails, or one that already has checks on its head. It never merges, never passes --admin, and never changes a workflow, a ruleset or a charter.",
  flags: {},
  operand: "The release pull request number, a positive whole number.",
  examples: [
    {
      command: "harness queue release-checks 3802",
      shows:
        "the first refusal that applies to PR 3802, or the line that every refusal passed and closing is not built yet",
    },
  ],
  exits: [
    {
      code: 1,
      meaning:
        "always in this build: a refusal applies, or every refusal passed and nothing was closed; stderr names the fix",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the pull request, its checks, the release proof and the active release runs from GitHub through gh and gh api; writes nothing",
  },
  seeAlso: ["judge release-proof", "judge merge"],
};
