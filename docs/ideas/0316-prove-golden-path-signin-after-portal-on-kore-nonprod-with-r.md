---
summary: Run F on kore-nonprod ran with golden-path-signin-after-portal on
hypothesis: With golden-path-signin-after-portal on, the sign-in platform (keycloak and backstage) can install after the portal stage and before the app delivery stage.
expected-outcome: The sign-in platform components install successfully, keycloak is accessible by its public route, and the first operator user can sign in and call the tile API.
measurement: Read the run F reads of owner-relay on issue 4955, head 1d6687b9e.
safety-pattern: feature-flagged
date: 2026-12-14
issue: 4955
---

# Idea 0316: Prove golden-path-signin-after-portal on kore-nonprod with run F

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: golden-path-signin-after-portal
- Environment: nonprod
- Build: 1d6687b9e1ac384ae0e54886572b5545e99f3338
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7685744687
- Recorded: 2026-12-14

Run F, head 1d6687b9e1ac384ae0e54886572b5545e99f3338. kore-platform-keycloak installed at 02:17:17Z. Keycloak did not wait for golden-path-undercurrent. All 8 Argo CD Applications showed Synced and Healthy. The second run exited 0 with no workload generation change. The first operator user signed in, and POST /api/tiles answered 201. Run B, head cd63ab0e6d3cca67e8975aee6a69ba053db84626, also confirmed the flag: in pass 2, kore-platform-keycloak installed at 01:32:56Z. Limit: the board header field Digest on nonprod shows "no digest".
