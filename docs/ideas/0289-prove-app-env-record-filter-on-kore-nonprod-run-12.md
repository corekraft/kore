---
summary: Run 12 on kore-nonprod ran with app-env-record-filter on and passed
hypothesis: With app-env-record-filter on, Argo CD makes an Application only for a record that lists the environment.
expected-outcome: No delivery-probe--nonprod and no golden-path-example--nonprod Application exists.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5557
outcome: confirmed
---

# Idea 0289: Prove app-env-record-filter on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: app-env-record-filter
- Environment: nonprod
- Build: c1b3831cb5b701e0d4e4017e3602b168cc17c594
- Wiring: app-env-record-filter on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: tools/kore/src/platform/golden-path-delivery-excluded-services.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: no delivery-probe--nonprod and no golden-path-example--nonprod Application; all 8 Synced and Healthy. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
