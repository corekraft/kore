---
summary: worktree-dependency-store works in local (live run)
hypothesis: With worktree-dependency-store on in local, session spawn --worktree links node_modules from the shared store and runs no npm ci when the key is present.
expected-outcome: A spawn with the key present makes no npm ci, its node_modules files share inodes with the store and are read-only, and its CPU falls against a spawn with the flag off.
measurement: Time three real reader spawns with --worktree: flag off, flag on with an empty store, flag on with the key present; check the inode and mode of a linked file.
safety-pattern: feature-flagged
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4325
outcome: confirmed
---

# Idea 0194: worktree-dependency-store works in local (live run)

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: worktree-dependency-store
- Environment: local
- Build: 91a0347da8bee3458d8a5ff4c4cd1b1e797d4159
- Wiring: worktree-dependency-store off; features sha256:628b513e53c26a98ecb2522b1556296fbc3e9d4c7651340cff8e9d5e1b1b0436
- Path: tools/harness/src/session/dependency-store.ts
- Evidence: https://github.com/corekraft/kore/issues/4325#issuecomment-7572929654
- Recorded: 2026-12-10

Three real reader spawns with --worktree on the owner's Mac: flag off ran npm ci twice (34.7 s CPU); flag on with an empty store ran npm ci and seeded the store (34.1 s CPU); flag on with the key present ran no npm ci and took 20.9 s CPU. The hit's linked files share the store's inode and are read-only.
