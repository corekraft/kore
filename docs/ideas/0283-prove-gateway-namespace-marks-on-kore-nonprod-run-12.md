---
summary: Run 12 on kore-nonprod ran with gateway-namespace-marks on and passed
hypothesis: With gateway-namespace-marks on, each namespace with a shared route carries the shared-gateway label on kore-nonprod.
expected-outcome: The label platform.kore.dev/shared-gateway=true sits on each namespace that holds a shared route and the route attaches.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5551
outcome: confirmed
---

# Idea 0283: Prove gateway-namespace-marks on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: gateway-namespace-marks
- Environment: nonprod
- Build: e5ed2742092fd121318a4e484dffdf1391d08afd
- Wiring: gateway-namespace-marks on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: infra/charts/platform-apis/templates/platform-namespace.yaml
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: the label is on backstage, keycloak, kore-system and undercurrent--nonprod, and the route is Accepted on kore-gateway. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
