---
summary: Run 12 on kore-nonprod ran with platform-organization-service-apis on and passed
hypothesis: With platform-organization-service-apis on, the Organization platform and its Services become Ready on kore-nonprod.
expected-outcome: The Organization platform and the 3 Services are Ready.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5553
outcome: confirmed
---

# Idea 0285: Prove platform-organization-service-apis on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: platform-organization-service-apis
- Environment: nonprod
- Build: a98bef45d98f276aa624bc3cd1fc2d83130bd0e8
- Wiring: platform-organization-service-apis on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: the Organization platform and the 3 Services are Ready. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
