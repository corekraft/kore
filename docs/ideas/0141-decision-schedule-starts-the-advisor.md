---
summary: The hourly decision schedule starts the advisor and its challengers, so no session has to read the lines
hypothesis: Starting the advisor from the schedule decides each released brief with no person or lead
expected-outcome: The decisions that the advisor makes rise over 14 days, and no released brief waits more than one day
measurement: A read of each brief released in the 14 days after the flag turns on, with the flow report's count of scheduled advisor decisions as support and the overturned advisor decisions as the guard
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

The primary metric is `advisorQuality.made`, because the `decision make` tool writes its events and this change does not. That count also includes the decisions of advisors that a lead starts by hand.

`advisorQuality.scheduled` supports it. It counts each issue that an advisor decided after the decision schedule started it. The schedule records one `decision.scheduled` event before it closes the brief. Older decisions get no event.

The manual read is the real test. A person or session reads each brief released in the 14 days after the flag turns on. The scheduled advisor must decide it within one day, with no person or lead. Do not count the proof runs. Do not record an outcome or revert the change from `harness evaluate` alone. Give that command the pull request that turns the flag on as `--changed-by-pr`.

[The owner keeps only money and charter briefs](0137-keep-money-only.md) has the same primary metric, and its window is open until 2026-12-21 at about 19:10 UTC. The [advisor decision on the metric](https://github.com/corekraft/kore/issues/3861#issuecomment-7506819214) set the start of `decision-start-advisor` after that window. It asked for a new decision before an earlier start.

On 2026-12-08 the owner [decided to turn the flag on now](https://github.com/corekraft/kore/issues/3861#issuecomment-7516798612). So the two windows overlap, and the count cannot show which idea moved it. The manual read decides the outcome of this idea.
