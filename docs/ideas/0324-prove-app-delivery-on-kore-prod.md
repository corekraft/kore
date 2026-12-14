---
summary: The prod install ran with app-delivery on
hypothesis: With app-delivery on, Argo CD delivers the app records of the platform to kore-prod.
expected-outcome: The Applications golden-path-undercurrent and service-records are Synced and Healthy and follow main.
measurement: Read the prod install report of owner-relay on the ticket of the prod install, head 8d1c542f8.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5675
outcome: confirmed
---

# Idea 0324: Prove app-delivery on kore-prod with the prod install

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: app-delivery
- Environment: prod
- Build: 21f1a17dc1baf57e07168a550e3a7006879dc50a
- Wiring: app-delivery on; features sha256:54233f52aa79e89e40ca5e7a708c3f8829b86f35f9750953161cea681216fdf1
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7686093914
- Recorded: 2026-12-14

Prod install head 8d1c542f8155cb3c40dcb3601776abfc395a1ed4, never merged. The run platform up exited 0 from 02:38:25Z to 02:54:39Z. 8 of 8 Argo CD Applications are Synced and Healthy. golden-path-undercurrent and service-records follow main.
