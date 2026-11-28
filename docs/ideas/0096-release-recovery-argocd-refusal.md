---
summary: Refuse a Helm rollback of an Argo CD-owned release, behind the release-recovery-argocd-refusal flag
hypothesis: With release-recovery-argocd-refusal on, a canceled upgrade of an argocd-owned release is refused, naming its git revert, and kore runs no helm rollback
expected-outcome: A canceled upgrade of an argocd-owned release is refused with its git revert named, and no helm rollback runs
measurement: Live proof in local with the flag on in a throwaway overlay copy and platform-argocd-delivery on: cancel an upgrade of an argocd-owned release, then check the refusal names the git revert and no helm rollback runs. Run only after #2122 and #1953 close, since the flag must not be activated before the pre-delivery window and app releases are handled
safety-pattern: feature-flagged
date: 2026-11-28
issue: 1541
---

# Idea 0096: release-recovery-argocd-refusal: refuse a Helm rollback of an Argo CD-owned release
