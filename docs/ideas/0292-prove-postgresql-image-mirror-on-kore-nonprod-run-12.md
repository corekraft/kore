---
summary: Run 12 on kore-nonprod ran with postgresql-image-mirror on and passed
hypothesis: With postgresql-image-mirror on, the PostgreSQL clusters run from the mirrored image on kore-nonprod.
expected-outcome: keycloak-db and backstage-db are healthy on mirror digests and the image inventory enforces.
measurement: Read the run record of run 12 on kore-nonprod, head 41a901d1, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5560
outcome: confirmed
---

# Idea 0292: Prove postgresql-image-mirror on kore-nonprod with run 12

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: postgresql-image-mirror
- Environment: nonprod
- Build: bc72439cd1b25680de31047f23033fc3568dea2a
- Wiring: postgresql-image-mirror on; features sha256:c1846e4c6f352f8f866e927d476e580061145ff1cfb91093c35a673b76575cfe
- Path: tools/kore/src/config/chart-delivery.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7667791556
- Recorded: 2026-12-13

Run 12, head 41a901d13ee26a9832c9416f7bbc36218a307a98: keycloak-db and backstage-db healthy on mirrored images; image inventory enforce, every image an internal digest. Limits: the run used template images for Undercurrent, an internal gateway, no public name and no public certificate.
