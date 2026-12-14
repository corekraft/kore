---
summary: The prod install ran with external-gateway-static-listener on
hypothesis: With external-gateway-static-listener on, the external gateway serves the platform wildcard name with a static listener.
expected-outcome: A browser that trusts public certificates loads the login form and the board.
measurement: Read the prod install report of owner-relay on the ticket of the prod install, head 8d1c542f8.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5672
outcome: confirmed
---

# Idea 0321: Prove external-gateway-static-listener on kore-prod with the prod install

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: external-gateway-static-listener
- Environment: prod
- Build: 5335e0635e1ba117cf50fbbe712aefcb42ecba72
- Wiring: external-gateway-static-listener on; features sha256:54233f52aa79e89e40ca5e7a708c3f8829b86f35f9750953161cea681216fdf1
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7686093914
- Recorded: 2026-12-14

Prod install head 8d1c542f8155cb3c40dcb3601776abfc395a1ed4, never merged. The run platform up exited 0 from 02:38:25Z to 02:54:39Z. A real Chrome window with no option to ignore certificate errors loads the Keycloak login form and the board. The platform realm discovery answers 200. Limit: no read in the report shows the issuer name of the served chain.
