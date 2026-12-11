---
summary: Each command or option newly registered in the harness or kore registry must appear in its guide
hypothesis: A check fails for a newly registered command or option that its guide does not name. So the new surface reaches the guide in the same change.
expected-outcome: In a replay first, the check catches at least 4 of the 7 docs-missing-new-surface send-backs with at most 3 of 60 clean pull requests flagged. After it is on, the family falls to 1 or fewer in 28 days.
measurement: Replay the check on the family's send-back heads and the 60 clean heads before you build it. Then count the family's send-backs for 28 days.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/4004
---

# Idea 0174: A check fails when a new command or option has no paired guide edit
