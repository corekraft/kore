---
summary: Attempt 6 on kore-nonprod ran with overlay-mirror-values on and passed
hypothesis: With overlay-mirror-values on, the loader reads platformMirror, the component sources and the mirror values files of the overlay.
expected-outcome: The rendered files name the mirror and running containers use mirror images.
measurement: Read the run record of attempt 6 on kore-nonprod, head 437a1cb2, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5596
outcome: confirmed
---

# Idea 0307: Prove overlay-mirror-values on kore-nonprod with attempt 6

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: overlay-mirror-values
- Environment: nonprod
- Build: d49d167959340cb1092347bbe2d32525022a9b20
- Wiring: overlay-mirror-values on; features sha256:4701c18512815ba7ead5983cf0d8b50f0b715ff2802942c87da017aeb5d66a1d
- Path: tools/kore/src/config/chart-delivery.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7669081392
- Recorded: 2026-12-13

Attempt 6, head 437a1cb288c16dedb545e0485d84e152158c98e5 (both passes exit 0): platformMirror is ghcr.io/corekraft/kore/mirror, 32 of 56 rendered files name it, the mirror values come from infra/environments/nonprod/values/mirror/, and 26 of 56 running containers have an image ID in the mirror. Gap: no k3s registry file was read and the kore-registry pods run docker.io images. Limit: a person login that lands in the app, the app database and the real Undercurrent images are not proven. Screenshots in the comment: sign-in page and template front page.
