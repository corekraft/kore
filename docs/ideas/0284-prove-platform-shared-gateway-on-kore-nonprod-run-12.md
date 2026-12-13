---
summary: Run 12 on kore-nonprod ran with platform-shared-gateway on and passed
hypothesis: With platform-shared-gateway on, the Undercurrent route attaches to the shared gateway on kore-nonprod.
expected-outcome: The HTTPRoute undercurrent.platform.nonprod.corekraft.ca is Accepted on kore-gateway.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5552
outcome: confirmed
---

# Idea 0284: Prove platform-shared-gateway on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-shared-gateway
- Environment: nonprod
- Build: 874421cdb3cb14fc5c49fb5ff38df6a768bcf78e
- Wiring: platform-shared-gateway on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: infra/charts/platform-apis/templates/service-composition.yaml
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: HTTPRoute undercurrent.platform.nonprod.corekraft.ca Accepted on kore-gateway, the namespace label is present. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
