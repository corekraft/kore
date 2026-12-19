---
summary: The nonprod step of app-delivery-queue: with the flag on in nonprod, kore delivery-pass orders a mixed arrival (revert, flag-off, bump, flag-on); with the flag off the queue part says skipped
hypothesis: With app-delivery-queue on in nonprod, kore delivery-pass for one fixture bump gives the queue order revert, flag-off, bump, flag-on. Three parts read app-delivery-queue and report skipped with the reason flag off when it is off: queueOrder (tools/kore/src/app-release/delivery-queue.ts line 3), changeScope (tools/kore/src/app-release/change-scope.ts line 3) and flagState (tools/kore/src/app-release/flag-state-change.ts line 51). The parts behind other flags, the bump checklist and the revert watch, are the same in both outputs.
expected-outcome: Both JSON outputs of kore delivery-pass for the same fixture bump, built from head (flag on) and from main (flag off), differ in exactly three parts, queueOrder, changeScope and flagState, which are the three that read app-delivery-queue, and in no other part; bumpChecklist and revertWatch are the same in both.
measurement: Run kore delivery-pass on one fixture file with each build and compare the two JSON outputs; the flag has no live caller, so no cluster is read.
safety-pattern: feature-flagged
date: 2026-12-18
issue: https://github.com/corekraft/kore/issues/1578
outcome: confirmed
---

# Idea 0341: Prove app-delivery-queue on kore-nonprod

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: app-delivery-queue
- Environment: nonprod
- Evidence: https://github.com/corekraft/kore/issues/1578#issuecomment-7835307785
- Recorded: 2026-12-18

owner-main waived the live run before the nonprod step of app-delivery-queue (delegated by the owner 2026-12-17); proof plan and way back are in the comment.

The outputs of kore delivery-pass on one fixture, built from head (flag on) and from main (flag off), are in https://github.com/corekraft/kore/issues/1578#issuecomment-7843253279. Exactly queueOrder, changeScope and flagState differ; bumpChecklist and revertWatch are the same. The waiver comment stays the basis for activating before a live run. owner-main corrected his plan wording from the queue part to these three parts in https://github.com/corekraft/kore/issues/1578#issuecomment-7841883943
