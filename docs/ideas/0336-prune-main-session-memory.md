---
summary: Prune the main session memory index
hypothesis: The memory index is about 9.4 KB with about 60 entries, some stale or in conflict (paused lanes, a past VPS handoff, Mac-only notes, a superseded retro model, zsh notes on a bash host); stale entries make leads dismiss live ones, as one lead did with the no-live-runs rule.
expected-outcome: The index keeps only current entries, and the zsh-based unquoted-glob guard is checked against the host shell.
measurement: Tokens per idea in the flow report over 14 days, and memory-rule breaks counted at the next retro.
safety-pattern: no-behaviour-change
date: 2026-12-16
kind: harness
hypothesis-metric: metrics.tokensPerIdea
hypothesis-direction: down
hypothesis-window: 14d
---

# Idea 0336: Prune the main session memory index
