---
summary: Reads after attempt 6 on kore-nonprod, with postgresql-image-mirror on
hypothesis: With postgresql-image-mirror on, the PostgreSQL pods run from the mirrored images on kore-nonprod.
expected-outcome: The images of the database pods start with the mirror prefix.
measurement: Read the two comments of owner-relay on the ticket of the local runs: the run record of attempt 6 and the reads after it, head 437a1cb2.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5625
outcome: confirmed
---

# Idea 0310: Prove postgresql-image-mirror on kore-nonprod with the reads after attempt 6

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: postgresql-image-mirror
- Environment: nonprod
- Build: a26486357597f44633c9e0317a517d16f45297e6
- Wiring: postgresql-image-mirror on; features sha256:4701c18512815ba7ead5983cf0d8b50f0b715ff2802942c87da017aeb5d66a1d
- Path: tools/kore/src/config/chart-delivery.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7669273247
- Recorded: 2026-12-13

Reads after attempt 6, head 437a1cb288c16dedb545e0485d84e152158c98e5, at 08:52:03Z ([the database image reads in the evidence comment](https://github.com/corekraft/kore/issues/4954#issuecomment-7669273247)): the pods backstage-db-1 and keycloak-db-1 run the images ghcr.io/corekraft/kore/mirror/cloudnative-pg:1.30.1 and ghcr.io/corekraft/kore/mirror/cnpg-postgresql-17:17.4, each by digest. The image inventory in enforce mode passed in attempt 6 ([the image inventory result in the run record of attempt 6](https://github.com/corekraft/kore/issues/4954#issuecomment-7669081392)). Limits: the reads cover the two database clusters of the platform, not a database of Undercurrent.
