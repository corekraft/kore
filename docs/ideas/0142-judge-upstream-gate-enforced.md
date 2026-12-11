---
summary: judge-upstream-gate stays in audit. A replay over the history of main found no would-pass pull request, so the sample cannot come from history, and the idea measures a would-pass count instead of flow metrics that cannot show the rule working.
hypothesis: In enforce, a feature-flagged pull request whose only gate is a refusal on a flag off in every overlay passes the precheck without an owner merge; in audit the verdict does not change. This is unproven: the replay found no such pull request on main.
expected-outcome: The sample counts 10 would-pass pull requests, each with no false positive over a closed 14-day window.
measurement: The sample code of the rule, once the audit window reads it: would-pass pull requests, false positives and the sample. Nothing counts them yet. The flow metrics below are read beside it and do not prove the rule.
safety-pattern: no-behaviour-change
date: 2026-12-08
kind: harness
hypothesis-metric: outcomes.ownerMinutes.perMerged
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: sendBacksPerMergedChange.current
issue: 2049
parent: #3183
---

# Idea 0142: The judge precheck passes a diff gated upstream by a refusal on a declared off flag

## Replay result, 2026-12-11

The replay decision, [Make judge-upstream-gate safe to enforce, then move it to enforce](https://github.com/corekraft/kore/issues/3954#issuecomment-7625774298), ran the rule's gate function over each first-parent commit of main. Each run compared the commit's diff with its parent. It used the overlays of that parent.

- Commits: 2206. Of them, 1068 are more than 14 days old.
- Commits with a flag that was off in each overlay: 2064. The first of them dates from 2026-11-11.
- Would pass: 0, in all commits and in the commits older than 14 days.
- Positive control: the same run finds three gates in the diff of [feat(cli): wire data backup, clone and openbao-restore into the data command](https://github.com/corekraft/kore/pull/3197). That pull request closed without a merge.
- The run used the gate function alone. The other precheck conditions can only lower the count.

A count of 0 from 0 matches is not evidence. The three gate functions of this shape on main sit in one file. None has a caller. So a replay cannot reach a sample of 10. New pull requests may not reach it either.

## Rule status

The rule `judge-upstream-gate` stays in audit. Audit mode changes no verdict.

The loop, not the owner, moves the rule to enforce, through `guardrail request` and `guardrail activate`, under [The delivery loop improves itself inside an owner charter](../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md). The loop moves the rule only after two conditions hold. First, the audit window counts 10 would-pass pull requests, each with no false positive over a closed 14-day window. Second, the loop plans again and merges the whole-diff and parsed-reading checks of [Make judge-upstream-gate safe to enforce, then move it to enforce](https://github.com/corekraft/kore/issues/3954). The decision record for the rule is [The judge precheck matches feature-flagged to a diff gated upstream by a refusal on a declared off flag](../domains/factory/decisions/0233-the-judge-precheck-matches-feature-flagged-to-a-diff-gated-upstream-by-a-refusal.md).

## Measurement

- **Primary:** the sample code that counts would-pass pull requests, their false positives, and the sample. Nothing counts them yet. The sample code in `tools/harness/src/hook/retro-upstream-sample.ts` has no caller outside its spec, and the audit window's `judge-upstream-gate` row holds only warnings, heeded, overridden and unresolved counts. Wiring the sample into the audit window is a step of [Make judge-upstream-gate safe to enforce, then move it to enforce](https://github.com/corekraft/kore/issues/3954), not done. A merged would-pass pull request is a false positive. Within 14 days after its merge, one of these follows it: a revert, a fix pull request that names it, or a judge send-back. The sample code sets this label, not a person.
- **Hypothesis metric:** `outcomes.ownerMinutes.perMerged` should fall, because a would-pass change merges with no owner step. It cannot move while the count is zero.
- **Guard metric:** `sendBacksPerMergedChange.current` must not rise. A false positive that the judge sends back shows there.

## Metrics replaced

The first version measured `rework.sendBacksPerIdea` and `rework.frictionPerIdea`. Neither can show that the rule works. The first moves with every kind of send-back, and the known cases are too few to show in 14 days. The second counts friction from other sources. It leaves this rule's own audit events out, so a change in it says nothing about this rule. The sample code, once wired, carries the proof.
