---
summary: The nonprod step of app-delivery-bump-checklist: with the flag on in nonprod, the bumpChecklist part of kore delivery-pass runs the nine checklist items from the input facts; with the flag off it says skipped with the reason flag off
hypothesis: With app-delivery-bump-checklist on in nonprod, kore delivery-pass for one fixture of one bump gives a decision in the bumpChecklist part from its nine items. With the flag off, the bumpChecklist part says skipped with the reason flag off. Only the bumpChecklist part reads app-delivery-bump-checklist: tools/kore/src/app-release/delivery-pass-decision.ts line 169 calls bumpChecklistPart; delivery-pass-bump-checklist.ts line 26 reads the flag (line 27 returns skipped); bump-checklist-gate.ts line 8 holds the read (line 3 the constant); bump-checklist-run.ts line 8 reads it again per item (five items in delivery-pass-build-checks.ts lines 23-35, four in delivery-pass-state-checks.ts lines 34-48). The parts app, queueOrder, changeScope, flagState and revertWatch do not read it. Four more files read it but no command reaches them: bump-checklist-merge.ts line 28, bump-checklist-tool.ts line 26, bump-checklist-signature-cosign.ts line 15 and bump-checklist-signature.ts line 12; no command wires the registry, signature or merge ports, so no running behaviour changes.
expected-outcome: Both JSON outputs of kore delivery-pass for the same fixture, built from head (flag on) and from main (flag off), differ in exactly one part, bumpChecklist, and in no other part.
measurement: Run kore delivery-pass on one fixture file (one bump of the app reference, checklist inputs given as facts) with each build and compare the two JSON outputs; the flag has no live caller of its ports, so no cluster, network or token is used.
safety-pattern: feature-flagged
date: 2026-12-18
issue: https://github.com/corekraft/kore/issues/1576
outcome: confirmed
---

# Idea 0343: Prove app-delivery-bump-checklist on kore-nonprod

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: app-delivery-bump-checklist
- Environment: nonprod
- Evidence: https://github.com/corekraft/kore/issues/1576#issuecomment-7848551068
- Recorded: 2026-12-18

owner-main waived the live run before the nonprod step of app-delivery-bump-checklist (delegated by the owner 2026-12-17); proof plan and way back are in the comment. The outputs of kore delivery-pass with the flag on and off follow on the ticket.

The outputs of kore delivery-pass on one fixture of one bump, built from head (flag on) and from main (flag off), are in https://github.com/corekraft/kore/issues/1576#issuecomment-7848816898. Exactly bumpChecklist differs: with the flag off it says skipped with the reason flag off, with the flag on it decides with a pass verdict and nine item results. app, queueOrder, changeScope, flagState and revertWatch are the same. The waiver comment stays the basis for activating before a live run.
