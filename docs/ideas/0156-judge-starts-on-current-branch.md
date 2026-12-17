---
summary: The judge spawn and the queue refuse a pull request that conflicts with main before a judge starts, so no judge time goes to a branch that cannot merge.
hypothesis: Session spawn for a judge and harness queue merge refuse a pull request whose merge state is DIRTY. Each refusal names the step the writer must take. No judge time then goes to a branch that cannot merge.
expected-outcome: Send-backs whose reason names a merge conflict fall over a window of the same length. The count of that family is not recorded yet, so no target is set.
measurement: Count the send-backs whose reason names a merge conflict for 28 days after the flag goes on, with sendBacksPerMergedChange.current.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: #3956
issue: https://github.com/corekraft/kore/issues/3986
---

# Idea 0156: No judge starts on a pull request that conflicts with main
