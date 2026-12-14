---
summary: The prod install ran with external-gateway on
hypothesis: With external-gateway on, the external gateway serves the public names of the platform.
expected-outcome: A browser with no option to ignore certificate errors loads the login form and the board.
measurement: Read the prod install report of owner-relay on the ticket of the prod install, head 8d1c542f8.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5671
outcome: confirmed
---

# Idea 0320: Prove external-gateway on kore-prod with the prod install

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: external-gateway
- Environment: prod
- Build: 8d1c542f8155cb3c40dcb3601776abfc395a1ed4
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7686093914
- Recorded: 2026-12-14

Prod install head 8d1c542f8155cb3c40dcb3601776abfc395a1ed4, never merged. The run platform up exited 0 from 02:38:25Z to 02:54:39Z. A browser with no option to ignore certificate errors loads the login form and the board. The report shows the HTTPRoute parents kore-gateway and kore-gateway-external. A later read of the same install shows that Gateway kore-gateway-external answered the public request. The read rests on the configuration and on the serial of the certificate, not on a gateway access log. The read is in [the prod reads of owner-relay](https://github.com/corekraft/kore/issues/4955#issuecomment-7687304989).
