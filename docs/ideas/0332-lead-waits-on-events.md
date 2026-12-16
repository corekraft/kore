---
summary: Lead sessions wait on events, not polling loops
hypothesis: Lead sessions spend tokens and quota on polling: 25 seq and sleep loops, 12 repeated failed-log reads of the same runs, and a shared REST quota that reached zero and held the lanes for about 25 minutes; judge precheck --json also prints a warning before its JSON, which broke parsing twice.
expected-outcome: Leads wait with gh event listen or hc wait, the tools warn before the REST quota runs low, and precheck --json writes warnings to stderr.
measurement: Foreground poll minutes per merged change in the flow report over 14 days.
safety-pattern: no-behaviour-change
date: 2026-12-16
kind: harness
hypothesis-metric: mainSession.foregroundPollMinutesPerMerged
hypothesis-direction: down
hypothesis-window: 14d
---

# Idea 0332: Lead sessions wait on events, not polling loops
