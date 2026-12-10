---
summary: Count each model that wrote a branch when a challenger judges a loop change
hypothesis: A loop change written by two models gets one challenger verdict per author model, so a verdict from a model that wrote part of the branch cannot stand for the whole branch
expected-outcome: No flow metric can show this change working, because no flow metric counts challenger verdicts or the author models of a merged change. The metric below is recorded only because the idea tool requires one; a rise or fall in it would come from other work.
measurement: The flow report send-backs per idea over 14 days, which is trailing over all closed ideas and cannot be limited to loop changes that two models wrote. The guard is lead time per merged change, so the change must not slow merges.
safety-pattern: no-behaviour-change
date: 2026-12-10
kind: harness
hypothesis-metric: rework.sendBacksPerIdea
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: leadTimePerMergedChange.current
issue: 4071
---

# Idea 0211: Count each model that wrote a branch when a challenger judges a loop change

## Why no flow metric shows the change

A challenger verdict writes no ledger event that a flow metric reads. The ledger kind `challenge.round` exists, but no code writes it and no flow metric reads it. The check would need a new ledger event and a new flow metric before its effect could be measured. Until then, the owner of the rule accepts that the change is judged by its tests and its guard only.
