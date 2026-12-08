---
summary: The judge spawn and the queue bring a branch up to main before a judge starts. So a merge is not refused for a moved main.
hypothesis: Session spawn for a judge and harness queue merge refuse a pull request whose merge state is BEHIND or DIRTY. Each refusal names the update-branch step. No judge time then goes to a branch that cannot merge.
expected-outcome: Send-backs in the branch-behind-main family fall from 18 to 2 or fewer over a window of the same length.
measurement: Count the send-backs whose reason names a conflict or a branch behind main for 28 days after the flag goes on, with sendBacksPerMergedChange.current.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: 0152
issue: https://github.com/corekraft/kore/issues/3986
---

# Idea 0156: No judge starts on a pull request that is behind main or conflicts with it
