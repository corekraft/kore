---
summary: Run 12 on kore-nonprod ran with platform-portal on and passed
hypothesis: With platform-portal on, the platform Applications are Synced and Healthy and the realm platform answers on kore-nonprod.
expected-outcome: All 8 Argo CD Applications are Synced and Healthy and the realm platform is reachable.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5554
outcome: confirmed
---

# Idea 0286: Prove platform-portal on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-portal
- Environment: nonprod
- Build: 205d95c00bc37c6ce5612d20a6fc868d499040d4
- Wiring: platform-portal on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: infra/charts/platform-keycloak/templates/organization.yaml
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: all 8 Applications Synced and Healthy, the Organization platform Ready, the realm platform reachable. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
