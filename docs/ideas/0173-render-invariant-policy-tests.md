---
summary: Policy tests over rendered output: RBAC for composed kinds, no name collisions, pinned workflow images, CronJob deadlines, satisfiable flag requirements
hypothesis: Policy tests check each rendered overlay for RBAC on composed kinds and for name collisions. They also check mounted rule files that load, pinned workflow images, CronJob deadlines and satisfiable flag requirements. When they do, these faults stop before review.
expected-outcome: In a replay first, the tests catch at least 7 of the 14 manifest-render-invariant send-backs with at most 3 of 60 clean pull requests flagged. After they are on, the family falls to 3 or fewer in 28 days.
measurement: Replay each test on the family's send-back heads and the 60 clean heads before you build it. Then count the family's send-backs for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: #3956
issue: https://github.com/corekraft/kore/issues/4003
---

# Idea 0173: Render-level policy tests check chart and overlay invariants on every overlay
