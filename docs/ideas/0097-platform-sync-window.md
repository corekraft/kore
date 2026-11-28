---
summary: Deny Argo CD syncs during a maintenance hold, behind the platform-sync-window flag
hypothesis: With platform-sync-window on and maintenanceHold set, the AppProject maintenance deny window refuses an Argo CD sync inside it, and a sync after the hold is cleared goes through
expected-outcome: A sync of an app inside the deny window is refused, and the same sync after the hold is cleared goes through
measurement: Live proof in local with platform-argocd-delivery and platform-sync-window on in a throwaway overlay copy, maintenanceHold set by hand (the reboot playbook is not built): attempt an Argo CD sync inside the window, then again after the hold is cleared, and record the outcome for platform-sync-window
safety-pattern: feature-flagged
date: 2026-11-28
issue: 1540
outcome: confirmed
---

# Idea 0097: platform-sync-window: deny Argo CD syncs inside a maintenance hold

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-sync-window
- Environment: local
- Evidence: live-proof-1540b run 2026-11-28 on kore-agents at 7b2438d1: kore-local-tls sync blocked by sync window 21:43:50Z-21:49:26Z under maintenanceHold, Succeeded after the hold cleared (logs .kore/proof/up3-hold.log, up4-cleared.log, sync-held.json, sync-cleared.txt; issue #1540 comment 7246348194)
- Recorded: 2026-11-28

With platform-sync-window on and maintenanceHold set, an Argo CD sync of kore-local-tls was blocked by the deny window; after the hold cleared it and a fresh sync succeeded
