---
summary: Run 12 on kore-nonprod ran with platform-argocd-delivery on and passed
hypothesis: With platform-argocd-delivery on, Argo CD holds the platform releases and every Application is Synced and Healthy on kore-nonprod.
expected-outcome: All 8 Argo CD Applications are Synced and Healthy after both passes.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5556
outcome: confirmed
---

# Idea 0288: Prove platform-argocd-delivery on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-argocd-delivery
- Environment: nonprod
- Build: 0a7cdb17df648e86e98e863a9c71876cc8eeced2
- Wiring: platform-argocd-delivery on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: all 8 Applications Synced and Healthy, both passes exit 0. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
