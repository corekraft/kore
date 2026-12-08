---
summary: The hourly decision schedule starts the advisor and its challengers, so no session has to read the lines
hypothesis: Starting the advisor from the schedule decides each released brief with no person or lead
expected-outcome: The decisions that the advisor makes rise over 14 days, and no released brief waits more than one day
measurement: The flow report's count of advisor decisions over 14 days, with the overturned advisor decisions as the guard, and a read of each brief that the schedule closed or handed over
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: advisorQuality.made
hypothesis-direction: up
hypothesis-window: 14d
guard-metric: advisorQuality.overturned
issue: https://github.com/corekraft/kore/issues/3816
---

# Idea 0141: The decision schedule starts the advisor
