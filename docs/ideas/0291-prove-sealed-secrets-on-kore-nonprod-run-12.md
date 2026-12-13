---
summary: Run 12 on kore-nonprod ran with sealed-secrets on and passed
hypothesis: With sealed-secrets on, the controller runs from the mirrored image and serves its public certificate on kore-nonprod.
expected-outcome: The Deployment is Available on the mirror digest and the public certificate is served.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5559
outcome: confirmed
---

# Idea 0291: Prove sealed-secrets on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: sealed-secrets
- Environment: nonprod
- Build: c29cfb0bf42f56c07f03fc49c662df9ab17c1981
- Wiring: sealed-secrets on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: tools/kore/src/config/chart-delivery.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: sealed-secrets Available on the mirrored image, public certificate served. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
