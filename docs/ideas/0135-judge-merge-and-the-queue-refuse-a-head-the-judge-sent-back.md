---
summary: Judge merge and the queue refuse a head the judge sent back
hypothesis: Refusing a head the judge sent back, in judge merge and in the merge queue, stops merges of sent-back heads.
expected-outcome: Merges of a head whose send-back is newer than its approval fall to zero.
measurement: Target: zero judge merges of a head whose send-back is newer than every approval, over 14 days. Guard, the cost: the count of merges the rule delays or refuses over the same 14 days, that is judge merge refusals on a head with a standing send-back, and queue runs that skip such a head or fail at judge merge. The flow report has no metric for either yet, so the counts come from the judge merge and queue output until one exists. The gate starts in enforce, not in audit, because the issue asks for the refusal and the gate only holds back a merge; if the guard shows more cost than the refusals prevent, the gate moves to audit.
safety-pattern: no-behaviour-change
date: 2026-12-07
issue: 3637
---

# Idea 0135: Judge merge and the queue refuse a head the judge sent back
