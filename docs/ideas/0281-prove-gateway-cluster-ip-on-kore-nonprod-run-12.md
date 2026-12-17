---
summary: Run 12 on kore-nonprod ran with gateway-cluster-ip on and passed
hypothesis: With gateway-cluster-ip on, the shared gateway Service is ClusterIP and the Gateway is Programmed on kore-nonprod.
expected-outcome: After both passes the gateway Service is ClusterIP and the Gateway is Programmed.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5549
outcome: confirmed
---

# Idea 0281: Prove gateway-cluster-ip on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: gateway-cluster-ip
- Environment: nonprod
- Build: f84724e30e04fec2470f15955b6d725acf3fc783
- Wiring: gateway-cluster-ip on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: tools/kore/src/platform/readiness-gateway.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: the gateway Service is ClusterIP, the Gateway is Programmed, both passes exit 0. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
