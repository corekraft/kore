---
summary: Measure the audit window of judge-charter-review, judge-loop-challenge and factory-budget from the ledger and GitHub, and record the ticket on each writer launch
hypothesis: Measuring the audit window of judge-charter-review, judge-loop-challenge and factory-budget from the shared ledger and GitHub lets guardrail promote move them to enforce on evidence, which should lower rework per idea
expected-outcome: rework.sendBacksPerIdea in the flow report falls over the 14 days after the change, and retro-scan reports a rules.audit row for each of the three rules
measurement: harness flow report rework.sendBacksPerIdea over 14 days from the merge date, with metrics.tokensPerIdea as the guard metric. Side effect: session.launch now carries idea, so the figures that read launch ideas step from the change date: attribution, writer-join (per-idea writer cost, change-rework, review-rounds, writer-tier-figures, cost-waiting-merged) and slot-wait. goal-metrics reads idea only on outcome and revert events and is unaffected. No open idea window is judged on these figures; all 27 harness ideas with a metric have an outcome
safety-pattern: no-behaviour-change
date: 2026-12-05
kind: harness
hypothesis-metric: rework.sendBacksPerIdea
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: metrics.tokensPerIdea
issue: 3388
parent: #3268
---

# Idea 0128: Measure the audit window of the three loop rules from the ledger
