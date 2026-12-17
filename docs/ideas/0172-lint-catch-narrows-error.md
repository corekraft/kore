---
summary: An added catch must narrow on the error or rethrow on some path, so unexpected errors are not swallowed
hypothesis: A lint rule flags an added catch that neither narrows on the error nor rethrows on some path. When it does, the writer keeps the AGENTS.md rule to handle only expected errors before review.
expected-outcome: In a replay first, the rule catches at least 5 of the 8 catch-swallows-errors send-backs with at most 3 of 60 clean pull requests flagged. After it is on, the family falls to 1 or fewer in 28 days.
measurement: Replay the rule on the family's send-back heads and the 60 clean heads before you build it. Then count the family's send-backs for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: #3956
issue: https://github.com/corekraft/kore/issues/4002
---

# Idea 0172: A lint rule flags a catch that treats every error as the expected one
