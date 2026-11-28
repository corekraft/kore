---
summary: Deny Argo CD syncs during a maintenance hold, behind the platform-sync-window flag
hypothesis: With platform-sync-window on and maintenanceHold set, the AppProject maintenance deny window refuses an Argo CD sync inside it, and a sync after the hold is cleared goes through
expected-outcome: A sync of an app inside the deny window is refused, and the same sync after the hold is cleared goes through
measurement: Live proof in local with platform-argocd-delivery and platform-sync-window on in a throwaway overlay copy, maintenanceHold set by hand (the reboot playbook is not built): attempt an Argo CD sync inside the window, then again after the hold is cleared, and record the outcome for platform-sync-window
safety-pattern: feature-flagged
date: 2026-11-28
issue: 1540
---

# Idea 0097: platform-sync-window: deny Argo CD syncs inside a maintenance hold
