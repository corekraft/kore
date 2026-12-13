---
summary: Attempt 6 on kore-nonprod ran with external-gateway-static-listener on and passed
hypothesis: With external-gateway-static-listener on, one wildcard listener serves the public names of kore-nonprod.
expected-outcome: The Keycloak and app hosts both answer with a verified certificate from the one listener https-platform.
measurement: Read the run record of attempt 6 on kore-nonprod, head 437a1cb2, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5592
outcome: confirmed
---

# Idea 0303: Prove external-gateway-static-listener on kore-nonprod with attempt 6

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: external-gateway-static-listener
- Environment: nonprod
- Build: 1febc71cebec3da774da8a12d6c9817e17891b0e
- Wiring: external-gateway-static-listener on; features sha256:4701c18512815ba7ead5983cf0d8b50f0b715ff2802942c87da017aeb5d66a1d
- Path: infra/charts/platform-config/templates/external-wildcard-certificate.yaml
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7669081392
- Recorded: 2026-12-13

Attempt 6, head 437a1cb288c16dedb545e0485d84e152158c98e5 (both passes exit 0): The well-known URL of Keycloak answers 200 and the app host answers 200, both with a verified certificate. Gap: the comment does not read the listener of the Gateway. Limit: a person login that lands in the app, the app database and the real Undercurrent images are not proven. Screenshots in the comment: sign-in page and template front page.
