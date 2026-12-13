---
summary: Reads after attempt 6 on kore-nonprod, with overlay-mirror-values on
hypothesis: With overlay-mirror-values on, the loader reads platformMirror, the component sources and the mirror values files of the overlay, and the images run from the mirror.
expected-outcome: The rendered files name the mirror, the running containers have mirror image IDs, and the node has no registry file that would hide a mirror.
measurement: Read the two comments of owner-relay on the ticket of the local runs: the run record of attempt 6 and the reads after it, head 437a1cb2.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5624
outcome: confirmed
---

# Idea 0309: Prove overlay-mirror-values on kore-nonprod with the reads after attempt 6

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: overlay-mirror-values
- Environment: nonprod
- Build: 24666e988759c46b1c63a62bc868644856e23033
- Wiring: overlay-mirror-values on; features sha256:4701c18512815ba7ead5983cf0d8b50f0b715ff2802942c87da017aeb5d66a1d
- Path: tools/kore/src/config/chart-delivery.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7669081392
- Recorded: 2026-12-13

Attempt 6, head 437a1cb288c16dedb545e0485d84e152158c98e5, in [the run record of attempt 6](https://github.com/corekraft/kore/issues/4954#issuecomment-7669081392), and the reads after it ([the reads after attempt 6 in the evidence comment](https://github.com/corekraft/kore/issues/4954#issuecomment-7669273247) at 08:52:03Z). platformMirror is ghcr.io/corekraft/kore/mirror, 32 of 56 rendered files name it, the mirror values come from infra/environments/nonprod/environment.yaml values files in infra/environments/nonprod/values/mirror/, and 26 of 56 running containers have an image ID in the mirror (sealed-secrets-controller and keycloak-server, for example). The read after attempt 6: /etc/rancher/k3s/registries.yaml does not exist on the kore-nonprod VM, so the node has no k3s registry mirror configuration, and the mirrored images are named by their ghcr.io/corekraft/kore/mirror references. Limits: the kore-registry pods run docker.io images; 30 of 56 containers are not in the mirror. The flag works by the image references in the rendered values; the node has no registry mirror file and none is claimed.
