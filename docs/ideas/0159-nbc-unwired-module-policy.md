---
summary: The judge sent back the same shape of change both ways, so the rule for unwired modules under no-behaviour-change needs one decision
hypothesis: The judge told one writer to declare no-behaviour-change for unused new modules and sent another writer back to expand-contract for the same shape. One recorded rule stops those send-backs.
expected-outcome: An ADR records the rule, the judge definition follows it, and no send-back in 28 days contradicts it.
measurement: Count the send-backs about an unwired new module and check each one against the ADR for 28 days.
safety-pattern: no-behaviour-change
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/3989
---

# Idea 0159: Decide if no-behaviour-change may add a module that nothing imports
