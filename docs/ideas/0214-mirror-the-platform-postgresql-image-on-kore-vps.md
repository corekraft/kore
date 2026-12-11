---
summary: On kore-vps, the platform database instances take their PostgreSQL image from the kore mirror.
hypothesis: With postgresql-image-mirror on in vps, the Keycloak and Backstage database instances run the PostgreSQL image of the kore mirror, so the image inventory is ready
expected-outcome: keycloak-db-1 and backstage-db-1 run the mirrored image by digest, image-inventory is ready and the up exits 0
measurement: Read the pod images and the platform status after a kore platform up on kore-vps
safety-pattern: feature-flagged
date: 2026-12-11
issue: https://github.com/corekraft/kore/issues/4719
outcome: confirmed
---

# Idea 0214: Mirror the platform PostgreSQL image on kore-vps

I wrote this record on 2026-12-11, after the run that it reports. It states no expectation that I wrote before that run.

The earlier statements are these:

- An earlier run [reported the image inventory as degraded on keycloak-db-1](https://github.com/corekraft/kore/issues/1404#issuecomment-7598744089).
- The [decision that the image must come from the mirror](https://github.com/corekraft/kore/issues/4031#issuecomment-7598950090) came after that report.
- The [decision to record this flag from the combined run](https://github.com/corekraft/kore/issues/4031#issuecomment-7611111279) came after the combined run.

## What was observed

The [combined run](https://github.com/corekraft/kore/issues/1404#issuecomment-7609953538) used commit 4797b5327cc293f8a7814f79850fd75f585a273f with the flag on in an overlay edit that is not committed. The up exited 0. The image inventory was ready. On 2026-12-11, a read showed that keycloak-db-1 and backstage-db-1 each run `ghcr.io/corekraft/kore/mirror/cnpg-postgresql-17:17.4` by digest.

## Safety

`feature-flagged`. The flag turns on only after `harness outcome record` with a live-run outcome for `postgresql-image-mirror` in vps, then `harness flag activate`.

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: postgresql-image-mirror
- Environment: vps
- Run: vps-dns-portal
- Build: 4797b5327cc293f8a7814f79850fd75f585a273f
- Wiring: postgresql-image-mirror off; features sha256:f5e8469c99d5b3f7f772d3133eb1343941bf222e0c97f415f04c377bd48e734d
- Path: kore platform up on kore-vps: the PostgreSQL instances of the platform Keycloak and Backstage
- Evidence: Combined run of 2026-12-11 from commit 4797b5327: https://github.com/corekraft/kore/issues/1404#issuecomment-7609953538 ; pod image reads of 2026-12-11
- Recorded: 2026-12-11

Confirmed. keycloak-db-1 and backstage-db-1 run the PostgreSQL image of the kore mirror by digest, the image inventory is ready and the up exited 0.

I corrected the Build line by hand. The record command wrote the commit of the checkout that recorded the outcome, `22deb76d0`. The run used `4797b5327cc293f8a7814f79850fd75f585a273f`.
