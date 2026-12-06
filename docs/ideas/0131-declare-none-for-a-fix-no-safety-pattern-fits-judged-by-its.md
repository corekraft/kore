---
summary: Declare none for a fix no safety pattern fits, judged by its test
hypothesis: A none declaration with one Reason line, judged only for a revertable fix its own test proves, stops false pattern declarations and the pattern-mismatch sends they cause
expected-outcome: Pattern-mismatch send-backs whose body says the pattern is false fall to 0 per 14 days
measurement: Flow report pattern-mismatch send-backs per PR head over 14 days, with the revert rate after merge as the guard; the none-declared events are counted from declaration.audited
safety-pattern: feature-flagged
date: 2026-12-06
kind: harness
hypothesis-metric: sendBackCategories.perPrHead.byCategory.pattern-mismatch
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: outcomes.reverts.rate
issue: https://github.com/corekraft/kore/issues/3461
---

# Idea 0131: Declare none for a fix no safety pattern fits, judged by its test
