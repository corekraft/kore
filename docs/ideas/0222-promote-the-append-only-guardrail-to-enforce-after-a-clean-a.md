---
summary: Promote the append-only guardrail to enforce after a clean audit window
hypothesis: If append-only blocks a hand edit of eval history, an operation journal or the stage ledger, no session changes those records by hand, and no rework follows from a broken record.
expected-outcome: append-only is in enforce mode with no false positive in 14 days; it warned 7 times in 4 sessions from 2026-11-18 to 2026-12-12 and every warning was heeded.
measurement: Run guardrail request append-only --to enforce with this idea and the retro scan, then count append-only blocks and their false positives in retro-scan --strict over 14 days.
safety-pattern: feature-flagged
date: 2026-12-12
kind: harness
hypothesis-metric: rework.sendBacksPerIdea
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: friction.total
issue: https://github.com/corekraft/kore/issues/4941
---

# Idea 0222: Promote the append-only guardrail to enforce after a clean audit window
