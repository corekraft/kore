---
summary: The nonprod step of app-delivery-revert: with the flag on in nonprod, the revertWatch part of kore delivery-pass gives a decision for an unhealthy bump; with the flag off it says skipped
hypothesis: With app-delivery-revert on in nonprod, kore delivery-pass for one fixture with an unhealthy bump gives a decision in the revertWatch part. With the flag off, the revertWatch part says skipped with the reason flag off. Only the revertWatch part reads app-delivery-revert: the gate at tools/kore/src/app-release/delivery-pass-decision.ts line 148, the read at tools/kore/src/app-release/revert-watch-flag.ts line 6 (constant line 3), and the second read at tools/kore/src/app-release/revert-watch-decision.ts line 42 (constant line 7). The parts bumpChecklist, queueOrder, changeScope and flagState do not read it and do not change.
expected-outcome: Both JSON outputs of kore delivery-pass for the same fixture, built from head (flag on) and from main (flag off), differ in exactly one part, revertWatch, and in no other part.
measurement: Run kore delivery-pass on one fixture file (app reference, no queue item, a bump 60 minutes old, an Application that is synced and not healthy) with each build and compare the two JSON outputs; the flag has no live caller, so no cluster is read.
safety-pattern: feature-flagged
date: 2026-12-18
issue: https://github.com/corekraft/kore/issues/1577
outcome: confirmed
---

# Idea 0342: Prove app-delivery-revert on kore-nonprod

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: app-delivery-revert
- Environment: nonprod
- Evidence: https://github.com/corekraft/kore/issues/1577#issuecomment-7845063976
- Recorded: 2026-12-18

owner-main waived the live run before the nonprod step of app-delivery-revert (delegated by the owner 2026-12-17); proof plan and way back are in the comment.

The outputs of kore delivery-pass on one fixture with an unhealthy bump, built from head (flag on) and from main (flag off), are in https://github.com/corekraft/kore/issues/1577#issuecomment-7845289485. Exactly revertWatch differs: with the flag off it says skipped with the reason flag off, with the flag on it decides a revert. bumpChecklist, queueOrder, changeScope and flagState are the same. The waiver comment stays the basis for activating before a live run
