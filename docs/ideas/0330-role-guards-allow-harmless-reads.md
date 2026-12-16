---
summary: Role guards allow harmless reads and data text
hypothesis: Most role guard blocks stop harmless work: in a sample of 60 blocks, 49 were needless (GET review reads matched as merges, heredoc text matched as commands, sed and node -e literals read as paths, plain git reads and scratch redirects in read-only roles, REPL in read-only roles).
expected-outcome: role-worktree and role-no-merge blocks fall by half while real violations (writes outside the worktree, fetches that create a local branch, gated commands) stay blocked.
measurement: Guard blocks per rule in the flow report over 14 days, plus a resample of 20 blocks per guard classified as real or needless.
safety-pattern: dark-launched
date: 2026-12-16
kind: harness
hypothesis-metric: guardBlocksByRule.role-worktree
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: guardBlocksByRule.role-no-merge
---

# Idea 0330: Role guards allow harmless reads and data text
