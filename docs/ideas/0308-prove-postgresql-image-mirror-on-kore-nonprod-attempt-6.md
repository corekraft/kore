---
summary: Attempt 6 on kore-nonprod ran with postgresql-image-mirror on and passed
hypothesis: With postgresql-image-mirror on, the PostgreSQL clusters run from the mirrored image on kore-nonprod.
expected-outcome: The image inventory in enforce mode passes, so every image is an internal digest.
measurement: Read the run record of attempt 6 on kore-nonprod, head 437a1cb2, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5597
outcome: confirmed
---

# Idea 0308: Prove postgresql-image-mirror on kore-nonprod with attempt 6

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: postgresql-image-mirror
- Environment: nonprod
- Build: f101fc670dbea0eb6fb45eee82b860866fd37ab9
- Wiring: postgresql-image-mirror on; features sha256:4701c18512815ba7ead5983cf0d8b50f0b715ff2802942c87da017aeb5d66a1d
- Path: tools/kore/src/config/chart-delivery.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7669081392
- Recorded: 2026-12-13

Attempt 6, head 437a1cb288c16dedb545e0485d84e152158c98e5 (both passes exit 0): The image inventory in enforce mode passed: every image is an internal digest, and the keycloak-db and backstage-db pods are in it. Gap: the comment names no database pod image directly. Limit: a person login that lands in the app, the app database and the real Undercurrent images are not proven. Screenshots in the comment: sign-in page and template front page.
