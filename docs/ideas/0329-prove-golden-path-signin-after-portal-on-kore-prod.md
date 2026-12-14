---
summary: The prod install ran with golden-path-signin-after-portal on
hypothesis: With golden-path-signin-after-portal on, an operator signs in to the app through Keycloak.
expected-outcome: A first operator signs in, lands on the board and writes a tile.
measurement: Read the prod install report of owner-relay on the ticket of the prod install, head 8d1c542f8.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5680
outcome: confirmed
---

# Idea 0329: Prove golden-path-signin-after-portal on kore-prod with the prod install

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: golden-path-signin-after-portal
- Environment: prod
- Build: 54e7f6695fe776416db67faef87ccdbbeb5a425f
- Wiring: golden-path-signin-after-portal on; features sha256:54233f52aa79e89e40ca5e7a708c3f8829b86f35f9750953161cea681216fdf1
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7686093914
- Recorded: 2026-12-14

Prod install head 8d1c542f8155cb3c40dcb3601776abfc395a1ed4, never merged. The run platform up exited 0 from 02:38:25Z to 02:54:39Z. A fresh browser profile ends on the Keycloak login form. The first operator user signs in and lands on the board. The call /api/whoami answers 200, and POST /api/tiles answers 201. A script typed the password, and no person typed it. Limit: the board header shows Digest no digest, which is expected today.
