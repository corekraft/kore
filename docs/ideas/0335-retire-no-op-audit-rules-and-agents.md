---
summary: Retire audit rules and agents that never act
hypothesis: Some audit rules and agents add load without effect: factory-budget was overridden 238 times and heeded 0 times, judge-loop-challenge was overridden 26 of 32 times, append-only and bare-agent-start-hc were never overridden and are promotable, and evidence-freshness, goal-check, product-lead and release-gate were never launched.
expected-outcome: Each such rule is enforced or removed, the two promotable rules run in enforce mode, and each unused agent is archived or gets a trigger that fires.
measurement: Tokens per idea in the flow report over 14 days, and the retro-scan audit and unused-agent lists at the next retro.
safety-pattern: no-behaviour-change
date: 2026-12-16
kind: harness
hypothesis-metric: metrics.tokensPerIdea
hypothesis-direction: down
hypothesis-window: 14d
---

# Idea 0335: Retire audit rules and agents that never act
