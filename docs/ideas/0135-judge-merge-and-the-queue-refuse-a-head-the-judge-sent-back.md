---
summary: Judge merge and the queue refuse a head the judge sent back
hypothesis: Refusing a head the judge sent back, in judge merge and in the merge queue, stops merges of sent-back heads.
expected-outcome: Merges of a head whose send-back is newer than its approval fall to zero.
measurement: Target: zero judge merges of a head whose send-back is newer than every approval, over 14 days. Guard: the count of queue runs that fail at judge merge over the same 14 days. The flow report has no metric for either yet.
safety-pattern: no-behaviour-change
date: 2026-12-07
issue: 3637
---

# Idea 0135: Judge merge and the queue refuse a head the judge sent back
