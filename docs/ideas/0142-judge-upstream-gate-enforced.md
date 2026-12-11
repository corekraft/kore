---
summary: judge-upstream-gate stays in audit. A replay over the history of main found no would-pass pull request, and the replay decision stops the work until the audit window counts 10 would-pass pull requests.
hypothesis: In enforce, a feature-flagged pull request whose only gate is a refusal on a flag off in every overlay passes the precheck without an owner merge. In audit the verdict does not change. This is unproven: the replay found no such pull request on main.
expected-outcome: The audit window counts 10 would-pass pull requests. Plan slices C and D again only if it does, and then run them before any move to enforce.
measurement: The count of audit warnings for judge-upstream-gate only reopens the work. The metrics below are the harness metrics that rule 4 of the loop charter needs. Nothing counts false positives or the sample yet.
safety-pattern: no-behaviour-change
date: 2026-12-08
kind: harness
hypothesis-metric: rework.sendBacksPerIdea
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: rework.frictionPerIdea
issue: 2049
parent: #3183
---

# Idea 0142: The judge precheck passes a diff gated upstream by a refusal on a declared off flag

## Status, 2026-12-11

The rule `judge-upstream-gate` stays in audit. Audit mode changes no verdict.

The replay decision, [Make judge-upstream-gate safe to enforce, then move it to enforce](https://github.com/corekraft/kore/issues/3954#issuecomment-7625774298), stops the sample wiring and slices C and D, and closes that ticket as not planned. Plan them again only if the audit window counts 10 would-pass pull requests, and then run C and D before any move to enforce. While the rule has 0 would-pass pull requests, the audit window cannot fill, so new pull requests probably cannot reach 10.

The loop moves the rule with `guardrail promote`. Promote cannot succeed for this rule today, because every merged warning reads as overridden. The reason is in the [decision record for the rule](../domains/factory/decisions/0233-the-judge-precheck-matches-feature-flagged-to-a-diff-gated-upstream-by-a-refusal.md#moving-the-rule-to-enforce).

## Replay, 2026-12-11

The replay ran the rule's gate function over each first-parent commit of main. Each run compared the commit's diff with its parent, using the overlays of that parent.

- Commits: 2206. Of them, 1068 are more than 14 days old.
- Commits with a flag that was off in each overlay: 2064. The first dates from 2026-11-11.
- Would pass: 0, in all commits and in the commits older than 14 days.
- Positive control: the same run finds three gates in the diff of [feat(cli): wire data backup, clone and openbao-restore into the data command](https://github.com/corekraft/kore/pull/3197). That pull request closed without a merge.

A count of 0 from 0 matches is not evidence. The three gates on main sit in one file, and none has a caller. So a replay cannot reach a sample of 10.

## Measurement

- **Count:** the audit window's `judge-upstream-gate` warnings, one per pull request. Each one says the pull request would pass.
- **False positive:** a merged would-pass pull request that a later revert, fix pull request or judge send-back shows was wrong, within 14 days of its merge. Nothing sets this label yet.
- **Sample:** the sample code in `tools/harness/src/hook/retro-upstream-sample.ts`. It has no caller outside its spec, and stays so while the work is stopped.
