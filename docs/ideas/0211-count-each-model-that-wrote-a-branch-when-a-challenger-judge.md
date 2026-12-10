---
summary: Count each model that wrote a branch when a challenger judges a loop change
hypothesis: A loop change written by two models gets one challenger verdict per author model, so a verdict from a model that wrote part of the branch cannot stand for the whole branch
expected-outcome: Send-backs per idea fall for loop changes that two models wrote
measurement: The flow report send-backs per idea over 14 days
safety-pattern: no-behaviour-change
date: 2026-12-10
kind: harness
hypothesis-metric: rework.sendBacksPerIdea
hypothesis-direction: down
hypothesis-window: 14d
issue: 4071
---

# Idea 0211: Count each model that wrote a branch when a challenger judges a loop change
