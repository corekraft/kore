---
summary: The nonprod step of app-delivery-queue: with the flag on in nonprod, kore delivery-pass orders a mixed arrival (revert, flag-off, bump, flag-on); with the flag off the queue part says skipped
hypothesis: With app-delivery-queue on in nonprod, kore delivery-pass for one fixture bump gives the queue order revert, flag-off, bump, flag-on; with the flag off the queue part says skipped with the reason flag off, and no other part changes.
expected-outcome: Both JSON outputs of kore delivery-pass for the same fixture bump, built from head (flag on) and from main (flag off), differ only in the queue part.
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

owner-main waived the live run before the nonprod step of app-delivery-queue (delegated by the owner 2026-12-17); proof plan and way back are in the comment
