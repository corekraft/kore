---
summary: The prod install ran with portal-staged-install on
hypothesis: With portal-staged-install on, the prod install no longer stops at kore-config-delivery.
expected-outcome: The install exits 0 and all 8 Argo CD Applications are Synced and Healthy.
measurement: Read the prod install report of owner-relay on the ticket of the prod install, head 8d1c542f8.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5679
outcome: confirmed
---

# Idea 0328: Prove portal-staged-install on kore-prod with the prod install

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: portal-staged-install
- Environment: prod
- Build: 79929f9c3046a39ec4f8ece63b4c8f727ae3ad25
- Wiring: portal-staged-install on; features sha256:54233f52aa79e89e40ca5e7a708c3f8829b86f35f9750953161cea681216fdf1
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7686093914
- Recorded: 2026-12-14

Prod install head 8d1c542f8155cb3c40dcb3601776abfc395a1ed4, never merged. The run platform up exited 0 from 02:38:25Z to 02:54:39Z. The install exits 0 and all 8 Argo CD Applications are Synced and Healthy. Limit: the report does not name the install order on prod. The install order is proven by run F on kore-nonprod.
