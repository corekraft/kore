---
summary: Stop role-no-merge blocking commands that merge nothing
hypothesis: If role-no-merge allows a read of pull request reviews through gh api, a help call such as harness outcome record --help, and gh auth token, it blocks only commands that can merge, and role sessions stop working around it.
expected-outcome: role-no-merge blocks fall from about 10 a day, as on 2026-12-08 to 2026-12-11, and every block left is a command that can merge.
measurement: Count role-no-merge blocks in retro-scan --strict and in the session transcripts before and after the flag turns on, and read a sample of the blocks left.
safety-pattern: feature-flagged
date: 2026-12-12
kind: harness
hypothesis-metric: friction.total
hypothesis-direction: down
hypothesis-window: 14d
issue: https://github.com/corekraft/kore/issues/4942
---

# Idea 0223: Stop role-no-merge blocking commands that merge nothing
