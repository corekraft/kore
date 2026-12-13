---
summary: An outcome claims a live run but says that no live run happened. harness outcome record refuses it. The two merged records with that fault need correction.
hypothesis: harness outcome record refuses source live-run when a summary or evidence says no live run happened or that no one verified the result. A waiver can then no longer pass as a live run.
expected-outcome: The flag-activation send-backs with this fault fall to 0. The replay caught 7 of 18 gated-change send-backs with 0 noise in 60 clean pull requests.
measurement: Count the outcome records with source live-run whose text says no live run happened, on main and in new records, for 28 days. Correct the two merged outcome records that the send-back friction analysis found with that fault.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: #3956
issue: https://github.com/corekraft/kore/issues/3987
---

# Idea 0157: harness outcome record refuses a live-run source whose text says no live run happened
