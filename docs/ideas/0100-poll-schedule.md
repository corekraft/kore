---
summary: Session starts skip their own GitHub poll while a scheduled ledger poll keeps the ledger fresh
hypothesis: With poll-schedule on, session starts on kore-agents skip their own GitHub poll while the scheduled ledger poll-github --every loop keeps the freshness stamp current, cutting poll CPU and GitHub requests without losing ledger events
expected-outcome: With the loop running and the flag on, session starts make no poll, the loop polls exit 0 and stamp, and the GitHub REST quota stays healthy
measurement: A kore-agents rehearsal on a throwaway copy: polls per session start with the flag off and on, CPU seconds per poll, the loop exit codes and stamp, and the REST rate limit before and after
safety-pattern: feature-flagged
date: 2026-11-29
issue: 2408
parent: #2156
---

# Idea 0100: poll-schedule: one scheduled GitHub poll on kore-agents instead of one per session start
