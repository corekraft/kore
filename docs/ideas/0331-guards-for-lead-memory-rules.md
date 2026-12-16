---
summary: Guards for lead rules that live only in memory
hypothesis: Lead sessions break rules kept only in memory under context pressure: pull and harness-build in the main checkout (9 times in one session), spawns with hc run instead of session spawn, no writer-cap check, and gated commands run inside writer worktrees.
expected-outcome: A guard or spawn-tool check covers each scriptable rule, and unstamped spawns fall to near zero.
measurement: Unstamped spawns in the flow report over 14 days, and guard blocks on main-checkout pull or build.
safety-pattern: dark-launched
date: 2026-12-16
kind: harness
hypothesis-metric: unstampedSpawns.total
hypothesis-direction: down
hypothesis-window: 14d
---

# Idea 0331: Guards for lead rules that live only in memory
