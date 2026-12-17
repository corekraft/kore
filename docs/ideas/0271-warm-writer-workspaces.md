---
summary: The agent host keeps a pool of ready worktrees with dependencies installed and the harness bundle built, and a writer claims one
hypothesis: The agent host keeps a pool of ready worktrees with dependencies installed and the harness bundle built, and a writer claims one. Then a writer starts in seconds, not minutes.
expected-outcome: The time from spawn to the first edit goes down, and the pool leaves few worktrees behind each day.
measurement: Record the time from spawn to the first edit before and after. Count the worktrees that the pool leaves behind each day.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5505
---

# Idea 0271: Warm writer workspaces

## Context

Lane: harness-lead. Now each writer makes its worktree, installs dependencies and builds the harness bundle at start.
