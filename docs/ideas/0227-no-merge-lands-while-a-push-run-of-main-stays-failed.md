---
summary: Refuse a merge while a push run of main stays failed, and clear the red state only by a repair or a passed full run on main
hypothesis: A merge that refuses while a push run of main stays failed keeps pull requests from landing on a red main
expected-outcome: No pull request merges while a push run of main is red and uncleared, and a repair pull request can still land
measurement: Count merges that land while main is red, read from the gate's recorded refusals
safety-pattern: feature-flagged
date: 2026-12-12
issue: 5099
---

# Idea 0227: No merge lands while a push run of main stays failed
