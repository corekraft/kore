---
summary: Recalibrate the factory-budget warning that is overridden 206 times in 207
hypothesis: If the factory-budget threshold is set from the lane mix that sessions actually accept, its warnings fall to the cases where the work should wait, and sessions stop spending tokens to read and override it.
expected-outcome: factory-budget warns fewer times in 14 days, and more than half of its warnings are heeded, against 1 heeded in 207 from 2026-11-18 to 2026-12-12.
measurement: Compare the factory-budget warned, heeded and overridden counts of retro-scan --strict before and after the flag turns on, and tokens per idea in the flow report.
safety-pattern: feature-flagged
date: 2026-12-12
kind: harness
hypothesis-metric: metrics.tokensPerIdea
hypothesis-direction: down
hypothesis-window: 14d
issue: https://github.com/corekraft/kore/issues/4939
---

# Idea 0220: Recalibrate the factory-budget warning that is overridden 206 times in 207
