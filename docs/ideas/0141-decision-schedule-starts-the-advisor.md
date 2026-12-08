---
summary: The hourly decision schedule starts the advisor and its challengers, so no session has to read the lines
hypothesis: Starting the advisor from the schedule decides each released brief with no person or lead
expected-outcome: The scheduled advisor decides each released brief within one day, with no person or lead
measurement: A read of each brief released in the 14 days after the flag turns on, with the flow report's count of scheduled advisor decisions as support and the overturned advisor decisions as the guard
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: advisorQuality.scheduled
hypothesis-direction: up
hypothesis-window: 14d
guard-metric: advisorQuality.overturned
issue: https://github.com/corekraft/kore/issues/3816
---

# Idea 0141: The decision schedule starts the advisor

`advisorQuality.scheduled` counts each issue that an advisor decided after the decision schedule started it. The schedule records one `decision.scheduled` event before it closes the brief. Older decisions get no event. `advisorQuality.made` stays as context, because it also counts the advisors that a lead starts by hand.

The [advisor decision on the metric](https://github.com/corekraft/kore/issues/3861) sets how to judge the outcome. The figure shows only that the schedule did the work. A person or session reads each released brief of the 14 days and checks that the scheduled advisor decided it within one day. Do not record an outcome from `harness evaluate` alone, and do not count the proof runs.
