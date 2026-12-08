---
summary: Clearer writer instructions for flagged and guard changes: a flag-off equality test and a test for each input the old guard refused
hypothesis: When writer.md tells the writer of a flagged or guard change to add a test that the flag-off output and writes equal main. It also tells the writer to add a test for each input the old guard refused. Then fewer changes leak behaviour with the flag off or loosen a guard.
expected-outcome: Send-backs in the flag-off-or-gate-boundary-wrong family fall from 12 to 4 or fewer over a window of the same length.
measurement: Replay 6 sent-back tasks of the family as evals with the old and the new writer text, then read the family's send-backs for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/4000
---

# Idea 0170: The writer tests that the flag-off output equals main and that the old guard refusals still hold
