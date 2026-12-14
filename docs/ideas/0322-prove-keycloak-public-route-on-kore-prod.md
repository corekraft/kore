---
summary: The prod install ran with keycloak-public-route on
hypothesis: With keycloak-public-route on, Keycloak answers on its public name.
expected-outcome: The platform realm discovery answers 200 with the public issuer, and the Keycloak root answers 404.
measurement: Read the prod install report of owner-relay on the ticket of the prod install, head 8d1c542f8.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5673
outcome: confirmed
---

# Idea 0322: Prove keycloak-public-route on kore-prod with the prod install

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: keycloak-public-route
- Environment: prod
- Build: 684fad6e432e339207cfb7269fa21a95a8d76505
- Wiring: keycloak-public-route on; features sha256:54233f52aa79e89e40ca5e7a708c3f8829b86f35f9750953161cea681216fdf1
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7686093914
- Recorded: 2026-12-14

Prod install head 8d1c542f8155cb3c40dcb3601776abfc395a1ed4, never merged. The run platform up exited 0 from 02:38:25Z to 02:54:39Z. The platform realm discovery answers 200 with the issuer https://keycloak.platform.corekraft.ca/realms/platform. The Keycloak root answers 404 as designed. Limit: the 404 reads of /admin and /realms/master are not in the report.
