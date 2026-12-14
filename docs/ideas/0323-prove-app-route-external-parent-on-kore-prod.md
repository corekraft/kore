---
summary: The prod install ran with app-route-external-parent on
hypothesis: With app-route-external-parent on, the HTTPRoute of the app also has the external gateway as parent.
expected-outcome: The HTTPRoute has the parents kore-gateway and kore-gateway-external.
measurement: Read the prod install report of owner-relay on the ticket of the prod install, head 8d1c542f8.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5674
outcome: confirmed
---

# Idea 0323: Prove app-route-external-parent on kore-prod with the prod install

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: app-route-external-parent
- Environment: prod
- Build: a44251bc78072358f09e57f2003ebe36739ae879
- Wiring: app-route-external-parent on; features sha256:54233f52aa79e89e40ca5e7a708c3f8829b86f35f9750953161cea681216fdf1
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7686093914
- Recorded: 2026-12-14

Prod install head 8d1c542f8155cb3c40dcb3601776abfc395a1ed4, never merged. The run platform up exited 0 from 02:38:25Z to 02:54:39Z. The HTTPRoute of the app has the parents kore-gateway and kore-gateway-external.
