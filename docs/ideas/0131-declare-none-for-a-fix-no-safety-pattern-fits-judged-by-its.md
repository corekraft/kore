---
summary: Declare none for a fix no safety pattern fits, judged by its test
hypothesis: A none declaration with one Reason line, judged only for a revertable fix its own test proves, stops false pattern declarations and the pattern-mismatch sends they cause
expected-outcome: Pattern-mismatch send-backs whose body says the pattern is false fall to 0 per 14 days
measurement: Flow report pattern-mismatch send-backs per PR head over 14 days, with the revert rate after merge as the guard; the none-declared events are counted from declaration.audited. Before activation, a replay of the built rule (all eight conditions) over at least the last 300 merged pull requests, with a challenger on another model labelling each match fix or new behaviour: at least 3 matches, none labelled new behaviour, none reverted, else the range widens and the flag stays off. Activation then runs harness flag activate in local. After activation, the flag turns off at the first none-declared merge reverted within 7 days or found to add new behaviour; at 10 none-declared merges or 14 days, whichever comes first, a challenger reads every one; with no read recorded 21 days after activation the flag turns off. The old window (14 days or 10 none-declared merges after the flag was on) could never complete, because none is refused while the flag is off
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
