---
summary: Run F on kore-nonprod ran with golden-path-signin-after-portal on
hypothesis: With golden-path-signin-after-portal on, the sign-in platform (keycloak and backstage) can install after the portal stage and before the app delivery stage.
expected-outcome: The sign-in platform components install successfully, keycloak is accessible by its public route, and the first operator user can sign in and call the tile API.
measurement: Read the run F reads of owner-relay on [Run kore platform up on the empty kore-prod with every flag off](https://github.com/corekraft/kore/issues/4955), head 1d6687b9e.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5666
outcome: confirmed
---

# Idea 0316: Prove golden-path-signin-after-portal on kore-nonprod with run F

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: golden-path-signin-after-portal
- Environment: nonprod
- Build: ade73fd721cee8e75d41f751e24ce266d960adbd
- Wiring: golden-path-signin-after-portal on; features sha256:1efc80eea5bb84611008e5571e66e7f87291aa8edb322fc8f53c8b45c16975fe
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7685744687
- Recorded: 2026-12-14

Run F from an empty kore-nonprod (head 1d6687b9e1ac384ae0e54886572b5545e99f3338, never merged) passed with both portal flags on: kore-platform-keycloak installed at 02:17:17Z without waiting for golden-path-undercurrent, which ended Synced and Healthy; 8 of 8 Argo CD Applications Synced and Healthy; the second run exited 0 with no workload generation change; the first operator user signed in and POST /api/tiles answered 201. Install order: https://github.com/corekraft/kore/issues/4955#issuecomment-7685754111. Run B on the half-installed cluster (head cd63ab0e6d3cca67e8975aee6a69ba053db84626, https://github.com/corekraft/kore/issues/4955#issuecomment-7685753817) passed the same way. Run A with both flags off stopped at kore-config-delivery. Limit: the board header field Digest shows no digest on nonprod and is not proven.
