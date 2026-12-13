---
summary: Changed-line coverage in CI check, so new code arrives with its own test
hypothesis: CI check measures coverage of the added lines and branches with the related unit tests. When it fails on an uncovered one, new code arrives with its own test.
expected-outcome: In a replay first, the check catches at least 3 of the 5 new-code-without-test send-backs with at most 3 of 60 clean pull requests flagged. After it is on, the family falls to 0 in 28 days.
measurement: Replay the check on the family's send-back heads and the 60 clean heads before you build it. Then count the family's send-backs for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: #3956
issue: https://github.com/corekraft/kore/issues/4005
---

# Idea 0175: CI check fails when an added line or branch runs in no related unit test
