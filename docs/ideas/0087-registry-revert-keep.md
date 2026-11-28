---
summary: registry-revert-keep spares each service's recent release-lock digests and their signature tags from the tag prune
hypothesis: With registry-revert-keep on, the registry tag prune spares the digests the revert record names and their .sig and .att tags, while expired per-run tags are still swept
expected-outcome: A flag-on local live run keeps a revert digest and its signature tags through a prune and sweeps an expired per-run tag; with the flag off the prune is unchanged
measurement: A live run of kore local up with the flag on and off against a seeded fixture repository (#2070)
safety-pattern: feature-flagged
date: 2026-11-28
issue: https://github.com/corekraft/kore/issues/2112
outcome: confirmed
---

# Idea 0087: Keep revert digests through a registry prune

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: registry-revert-keep
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/2070#issuecomment-7152598376 (kore local up attempt 2, head 756c8126, v0.27.0 release locks)
- Recorded: 2026-11-28

Flag on: the revert digest D1 and its .sig and .att tags survived the prune and the expired E1 was swept; flag off: the prune swept D1 and E2 as before. The depth-of-three rule could not be told apart from the soak rule until #1485 lands.
