---
summary: pr open runs its evidence in the workflow while evidence-in-ci is on in local
hypothesis: With evidence-in-ci on in local, pr open starts the evidence workflow and makes no checkout under .kore/evidence for its pull request
expected-outcome: The evidence workflow run starts, the kore/evidence status and the Evidence section appear on the head, and no .kore/evidence checkout is made
measurement: Run pr open on a proof pull request with the flag on in the worktree, then list .kore/evidence and read the workflow run and the head's status
safety-pattern: dark-launched
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4614
outcome: confirmed
---

# Idea 0208: evidence-in-ci works in local (live run)

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: evidence-in-ci
- Environment: local
- Build: ed4403832090cbeedb2c9b9a6871f395e49b35e6
- Wiring: evidence-in-ci off; features sha256:cdede76c4f5a3fa3ca4d4427c4a33be46443f00e37eaca37463d4fd03fd3993a
- Path: tools/harness/src/cli/pr-open-evidence.ts
- Evidence: https://github.com/corekraft/kore/actions/runs/48602587524 on https://github.com/corekraft/kore/pull/4618
- Recorded: 2026-12-10

With the flag on, pr open on the pull request [proof only, do not merge: evidence-in-ci works in local](https://github.com/corekraft/kore/pull/4618) started the evidence workflow. The head got the kore/evidence status success and the Evidence section. The host made no checkout under .kore/evidence for that pull request.

The first run refused a code profile without a diagram and a test, as the profile rules require. The writer then ran pr evidence with both, and that run succeeded.

Unit tests of pr open with the flag off ran the commands on the host and never started the workflow. A unit test for a fork head covered the rerun on the host. No test pins the error text of the workflow for a fork head.

The Proof part of the evidence showed that its named test also passes at the merge base. This outcome proves the route, not the throwaway change of the proof pull request.
