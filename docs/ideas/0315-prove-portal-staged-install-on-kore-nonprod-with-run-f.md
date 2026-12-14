---
summary: Run F on kore-nonprod ran with portal-staged-install on
hypothesis: With portal-staged-install on, the portal components install in the correct stage after golden-path-delivery and before the sign-in platform.
expected-outcome: The portal components install with their dependencies satisfied, all Argo CD Applications show Synced and Healthy, and the first operator user can sign in.
measurement: Read the run F reads of owner-relay on [Run kore platform up on the empty kore-prod with every flag off](https://github.com/corekraft/kore/issues/4955), head 1d6687b9e.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5665
outcome: confirmed
---

# Idea 0315: Prove portal-staged-install on kore-nonprod with run F

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: portal-staged-install
- Environment: nonprod
- Build: fe00db76477a4fea9e521396b21018620c2bf215
- Wiring: portal-staged-install on; features sha256:1efc80eea5bb84611008e5571e66e7f87291aa8edb322fc8f53c8b45c16975fe
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7685744687
- Recorded: 2026-12-14

Run F from an empty kore-nonprod (head 1d6687b9e1ac384ae0e54886572b5545e99f3338, never merged) passed with both portal flags on: kore-config-delivery installed at 02:15:35Z and kore-platform-keycloak at 02:17:17Z without waiting for golden-path-undercurrent; 8 of 8 Argo CD Applications Synced and Healthy; the second run exited 0 with no workload generation change; a first operator signed in and POST /api/tiles answered 201. Install order: https://github.com/corekraft/kore/issues/4955#issuecomment-7685754111. Run B on the half-installed cluster (head cd63ab0e6d3cca67e8975aee6a69ba053db84626, https://github.com/corekraft/kore/issues/4955#issuecomment-7685753817) passed the same way. Run A with both flags off stopped at kore-config-delivery. Limit: the board header field Digest shows no digest on nonprod and is not proven.
