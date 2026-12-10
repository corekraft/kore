---
summary: The judge definition says when a change behind an off flag is feature-flagged, so a correct flag-off change is not sent back as a dark launch
hypothesis: Stating in the judge definition what a change behind a declared off flag is, and when a pattern must hold, makes the light judge accept correct feature-flagged changes it now sends back
expected-outcome: Correct feature-flagged changes pass the first judge verdict, and send-backs per idea fall
measurement: The flow report's send-backs per idea over 14 days from the first merge after this change, read against the trailing average
safety-pattern: no-behaviour-change
date: 2026-12-10
kind: harness
hypothesis-metric: rework.sendBacksPerIdea
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: metrics.sessionsPerIdea
issue: 4654
---

# Idea 0211: The light judge accepts a flag-off change as feature-flagged
