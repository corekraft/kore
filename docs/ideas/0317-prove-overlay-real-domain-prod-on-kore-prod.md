---
summary: The prod install ran with overlay-real-domain-prod on
hypothesis: With overlay-real-domain-prod on, the prod overlay gives the real domain corekraft.ca to the platform and the app.
expected-outcome: The app answers on undercurrent.platform.corekraft.ca with a certificate that a browser trusts.
measurement: Read the prod install report of owner-relay on the ticket of the prod install, head 8d1c542f8.
safety-pattern: feature-flagged
date: 2026-12-14
issue: https://github.com/corekraft/kore/issues/5668
outcome: confirmed
---

# Idea 0317: Prove overlay-real-domain-prod on kore-prod with the prod install

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: overlay-real-domain-prod
- Environment: prod
- Build: 7bea32688afa8d012f237ade2364bc56446f691c
- Wiring: overlay-real-domain-prod on; features sha256:54233f52aa79e89e40ca5e7a708c3f8829b86f35f9750953161cea681216fdf1
- Path: tools/kore/src/config/overlay-files.ts
- Evidence: https://github.com/corekraft/kore/issues/4955#issuecomment-7686093914
- Recorded: 2026-12-14

Prod install head 8d1c542f8155cb3c40dcb3601776abfc395a1ed4, never merged. The run platform up exited 0 from 02:38:25Z to 02:54:39Z. The app answers on https://undercurrent.platform.corekraft.ca. A real Chrome window with no option to ignore certificate errors loads the login form and the board. Limit: no read shows the issuer name of the served chain.
