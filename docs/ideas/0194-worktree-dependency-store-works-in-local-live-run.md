---
summary: worktree-dependency-store works in local (live run)
hypothesis: With worktree-dependency-store on in local, session spawn --worktree links node_modules from the shared store and runs no npm ci when the key is present.
expected-outcome: A spawn with the key present makes no npm ci, its node_modules files share inodes with the store and are read-only, and its CPU falls against a spawn with the flag off.
measurement: Time three real reader spawns with --worktree: flag off, flag on with an empty store, flag on with the key present; check the inode and mode of a linked file.
safety-pattern: feature-flagged
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4325
---

# Idea 0194: worktree-dependency-store works in local (live run)
