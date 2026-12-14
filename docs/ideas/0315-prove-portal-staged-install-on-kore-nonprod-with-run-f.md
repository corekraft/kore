---
summary: Run F on kore-nonprod ran with portal-staged-install on
hypothesis: With portal-staged-install on, the portal components install in the correct stage after golden-path-delivery and before the sign-in platform.
expected-outcome: The portal components install with their dependencies satisfied, all Argo CD Applications show Synced and Healthy, and the first operator user can sign in.
measurement: Read the run F reads of owner-relay on issue 4955, head 1d6687b9e.
safety-pattern: feature-flagged
date: 2026-12-14
issue: 4955
---

# Idea 0315: Prove portal-staged-install on kore-nonprod with run F

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: portal-staged-install
- Environment: nonprod
- Build: 1d6687b9e1ac384ae0e54886572b5545e99f3338
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7685744687
- Recorded: 2026-12-14

Run F, head 1d6687b9e1ac384ae0e54886572b5545e99f3338. kore-golden-path-delivery installed at 02:15:31Z. kore-config-delivery installed at 02:15:35Z. kore-platform-keycloak installed at 02:17:17Z. All 8 Argo CD Applications showed Synced and Healthy. The second run exited 0 with no workload generation change. The first operator user signed in, and POST /api/tiles answered 201. Run B, head cd63ab0e6d3cca67e8975aee6a69ba053db84626, also confirmed the flag: in pass 2, kore-config-delivery upgraded at 01:30:14Z and kore-platform-keycloak installed at 01:32:56Z. Limit: the board header field Digest on nonprod shows "no digest".
