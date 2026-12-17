---
summary: Recalibrate judge-loop-challenge, which is overridden in 23 of 33 warnings
hypothesis: If judge-loop-challenge warns only on a loop change that has no challenger verdict from another model, the judge heeds most of its warnings and fewer loop changes are sent back.
expected-outcome: More than half of judge-loop-challenge warnings are heeded in 14 days, against 6 of 33 from 2026-11-18 to 2026-12-12.
measurement: Compare the judge-loop-challenge warned, heeded and overridden counts of retro-scan --strict before and after the flag turns on, and send-backs per idea in the flow report.
safety-pattern: feature-flagged
date: 2026-12-12
kind: harness
hypothesis-metric: rework.sendBacksPerIdea
hypothesis-direction: down
hypothesis-window: 14d
issue: https://github.com/corekraft/kore/issues/4940
---

# Idea 0221: Recalibrate judge-loop-challenge, which is overridden in 23 of 33 warnings
