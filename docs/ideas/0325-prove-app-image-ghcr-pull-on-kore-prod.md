---
summary: The prod install ran with app-image-ghcr-pull on
hypothesis: With app-image-ghcr-pull on, the pods run the ghcr images of the app by digest.
expected-outcome: The bff and frontend pod digests equal the digests of the release file.
measurement: Read the prod install report of owner-relay on the ticket of the prod install, head 8d1c542f8.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5676
outcome: confirmed
---

# Idea 0325: Prove app-image-ghcr-pull on kore-prod with the prod install

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: app-image-ghcr-pull
- Environment: prod
- Build: 8d1c542f8155cb3c40dcb3601776abfc395a1ed4
- Path: tools/kore/src/config/features.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7686093914
- Recorded: 2026-12-14

Prod install head 8d1c542f8155cb3c40dcb3601776abfc395a1ed4, never merged. The run platform up exited 0 from 02:38:25Z to 02:54:39Z. The bff pod digest ce56d3c594fa and the frontend pod digest 6a4f35d65507 equal infra/environments/prod/services/undercurrent.release.json.
