---
summary: an unreadable challenger verdict comment counts as doubt behind decision-unreadable-verdict
hypothesis: With decision-unreadable-verdict on, a brief whose challenger verdict comment cannot be read goes to the owner instead of taking its default, so fewer defaults stand that the owner later sends back.
expected-outcome: Fewer briefs with an unreadable verdict comment take their default, and the owner sees each one in the inbox.
measurement: The rework.sendBacksPerIdea flow report metric over 14 days, with metrics.tokensPerIdea as the guard.
safety-pattern: feature-flagged
date: 2026-12-05
kind: harness
hypothesis-metric: rework.sendBacksPerIdea
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: metrics.tokensPerIdea
issue: 3359
parent: 3268
---

# Idea 0128: an unreadable challenger verdict comment counts as doubt behind decision-unreadable-verdict
