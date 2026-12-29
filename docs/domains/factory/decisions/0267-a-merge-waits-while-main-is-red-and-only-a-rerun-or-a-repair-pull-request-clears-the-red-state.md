---
status: accepted
summary: No merge lands while a push run of the check workflow on main has failed and no clear answers it; a later green push run clears nothing.
date: 2026-12-12
last-verified: 2026-12-24
---

# ADR 0267: A merge waits while main is red, and only a rerun or a repair pull request clears the red state

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge), under [No merge lands while a check run of a push to main has failed and is not cleared](https://github.com/corekraft/kore/issues/5099). The advisor's decision on that ticket sets the clearing rule below.

## Context

On 2026-12-12 the check run of main failed at 14:07 UTC, run id 48983573863 ([the failed run](https://github.com/corekraft/kore/actions/runs/48983573863)). Later push runs were green, because a push run tests only the files of its own change. Merges went on for 74 minutes, until [test(platform): mock the probe target helm args in the external gateway delivery spec](https://github.com/corekraft/kore/pull/5066) landed. Each pull request that merged main in between went red.

Three paths land a pull request, and each one runs `runMerge` in [judge-merge-commands.ts](../../../../tools/harness/src/cli/judge-merge-commands.ts):

- `harness judge merge` runs `runMerge` directly.
- `harness queue merge` lands each pull request through `mergeCommand.run`, which is `runMerge`.
- The release path is `mergeRelease` in [judge-merge-release.ts](../../../../tools/harness/src/cli/judge-merge-release.ts). `runMerge` calls it for a release pull request, as [A release pull request lands through the judge on a release content proof](0235-a-release-pull-request-lands-through-the-judge-on-a-release-content-proof.md) describes.

`runMerge` is the one place that all three paths call. Each path reaches its squash or its release merge only after the precheck. A role pane cannot run `gh pr merge`: [guard-role-merge.ts](../../../../tools/harness/src/hook/guard-role-merge.ts) refuses it. The owner relay can run `gh pr merge --admin`. No harness code sees that call, so the relay has a written rule, in item 6 below.

## Decision

1. **The red state.** A push run of [check.yml](../../../../.github/workflows/check.yml) on main that is not green makes main red. A run is not green when GitHub still queues or runs it, except a first attempt. A first attempt that is still running is not red, so a merge does not wait for the run of the merge before it. A rerun that is still queued or running is red until it ends. A run is also not green when its conclusion is not success. A failure, a timeout, a cancel, a startup failure, an action that needs approval, and an unknown conclusion all count. A failed read, or a page that holds fewer runs than GitHub reports, also counts as red.
2. **What clears a red run.** The rule has four clears. This change builds the first three.
   - B. A rerun of the same run whose latest attempt passed. A run's conclusion comes from its latest attempt, so a rerun that passed reads green.
   - A. A repair pull request. Its body has the line `Repairs: <run id>`, and its current head has a passed full run. Its merge clears the run it names.
   - C. A full run dispatched on main that passed, whose head is at or after the failed commit. A person dispatches it with `gh workflow run full.yml --ref main`, and only while main stays red. The read checks "at or after" with the compare of the two commits through the GitHub API: the answers `ahead` and `identical` clear the run. A failed compare leaves the run red. A failed listing of the dispatched runs refuses the merge, as every failed read does. A full run before the failed commit clears nothing.
   - D. An owner clear, which posts a signed comment. This change does not build it. The owner clear command and its trailer come in a later change.

   A later green push run clears nothing.

3. **No deadlock.** While main has a red run, only a repair merges. A repair names every failed run with a `Repairs:` line. Its current head also has a passed full run. A run that is still running blocks every merge. The repair lands, and its merge clears the runs it names.
4. **Where the gate sits.** `runMerge` checks the red state before the squash or the release merge, on every path.

   The gate sits behind the `main-red-gate` harness flag. Its guardrail rule `main-red` sets the mode. The gate starts in audit, as [Audit before enforce](../../../principles/platform/README.md) requires.

   In audit mode, the gate records the refusal in the merge output and in the JSON result. It does not refuse. In enforce mode, the gate refuses. The refusal names the failed commit, the run link, the run id and the fixes.

5. **The read.** The read keeps no stored file. Each call reads one page of the newest 100 push runs of check.yml on main through gh. A failed run older than that page is not read. Each call reads the merged pull requests of main, and it reads the full run of each repair head. It also reads the newest 100 full runs dispatched on main, and it compares each passed one with each failed commit.
6. **Owner relay rule.** Before each `gh pr merge --admin`, the owner relay runs `harness main-red status`. When that command reports red, the relay merges only a pull request that passes item 3. The relay never admin-merges past red. Text alone states this rule. No code enforces it.
7. **The status command.** `harness main-red status` prints the red state, with the fixes for each red run. It exits non-zero while main stays red, and it takes `--json`. It changes nothing.

## Consequences

- The gate starts in audit. The owner turns it on with `harness flag activate` after a recorded outcome, as [Platform](../../../principles/platform/README.md) states.
- An author types a repair marker. The gate checks that the marker names the red run. It also checks that the current head has a passed full run. A wrong marker therefore does not clear.
- The full run of a repair head tests the head, not the merged result. [The full workflow tests the merged result of the branch and main](https://github.com/corekraft/kore/issues/5098) makes that run test the merged result. Until it lands, the repair rule checks only the head.
- For a merge into another repository, the gate reads the red state of that repository's main, and its refusal names that repository.
- A read that GitHub rate-limits, or a page that fails, refuses the merge. That is the intended fail-closed behavior.
- A red run older than the page in item 5 is not read. A later change must widen the read before main can stay red that long without a refusal.
- The admin path is a written rule only. The owner clear is not built here.

## Refinement, 2026-12-12: a first attempt is not red, and clear C is built

The first live read of the gate, after [the gate refusing a merge while a push run of main is red](https://github.com/corekraft/kore/pull/5109) had merged, showed two wrong reasons for red. A first attempt that was still running held every merge that followed it. Five failed push runs of that day stayed red with no clear, because their fixes landed without a `Repairs:` line. The ticket [The red-main gate counts a running first attempt as red and has no way to clear old failed runs](https://github.com/corekraft/kore/issues/5189) records both.

This refinement changes item 1, so that only a rerun that is still running is red while it runs. It builds clear C in item 2, so that a passed full run dispatched on main, at or after a failed commit, clears the failed run. The owner clear, clear D, is still not built.

## Refinement, 2026-12-24: queue merge lands through `landMerge`

`harness queue merge` now lands each pull request through `landMerge`, and no longer through `mergeCommand.run`. `landMerge` calls `runMerge`, so `runMerge` stays the one place that all three paths call.

Refined by [The judge commands and queue merge check the role of their session](0402-the-judge-commands-and-queue-merge-check-the-role-of-their-session.md). It adds a role check in `runMerge`, before the squash or the release merge.
