---
summary: Session starts skip their own GitHub poll while a scheduled ledger poll keeps the ledger fresh
hypothesis: With poll-schedule on, session starts on kore-agents skip their own GitHub poll while the scheduled ledger poll-github --every loop keeps the freshness stamp current, cutting poll CPU and GitHub requests without losing ledger events
expected-outcome: With the loop running and the flag on, session starts make no poll, the loop polls exit 0 and stamp, and the GitHub REST quota stays healthy
measurement: A kore-agents rehearsal on a throwaway copy: polls per session start with the flag off and on, CPU seconds per poll, the loop exit codes and stamp, and the REST rate limit before and after
safety-pattern: feature-flagged
date: 2026-11-29
issue: 2408
parent: #2156
outcome: confirmed
---

# Idea 0100: poll-schedule: one scheduled GitHub poll on kore-agents instead of one per session start

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: poll-schedule
- Environment: local
- Evidence: kore-agents rehearsal 2026-11-29 18:44-19:08 UTC on a throwaway worktree copy (KORE_ROOT, flag on only in the copy), real hooks and real GitHub polls: https://github.com/corekraft/kore/issues/2408#issuecomment-7261056088
- Recorded: 2026-11-29

With poll-schedule on and the --every 300 loop running, 4 session starts made 0 GitHub polls (flag off: 3 polls for 4 starts); the one-shot poll exited 0 and the loop polls stamped the ledger (first stamp at 170 s); about 46 CPU s per poll; the REST quota stayed healthy (4729/5000 after); events still recorded (issue.ready, owner.action, ci.main, pr.opened); a one-shot poll writes no stamp, so the Mac keeps its per-session poll.
