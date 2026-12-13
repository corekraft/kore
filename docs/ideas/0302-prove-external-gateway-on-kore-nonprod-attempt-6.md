---
summary: Attempt 6 on kore-nonprod ran with external-gateway on and passed
hypothesis: With external-gateway on, the app host answers on the public IP through the external Gateway on kore-nonprod.
expected-outcome: https://undercurrent.platform.nonprod.corekraft.ca/ answers 200 with a verified certificate.
measurement: Read the run record of attempt 6 on kore-nonprod, head 437a1cb2, posted by owner-relay.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5591
outcome: confirmed
---

# Idea 0302: Prove external-gateway on kore-nonprod with attempt 6

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: external-gateway
- Environment: nonprod
- Build: 20e338fcc4cfe89a2c8bb499362b66c4da71114d
- Wiring: external-gateway on; features sha256:4701c18512815ba7ead5983cf0d8b50f0b715ff2802942c87da017aeb5d66a1d
- Path: tools/kore/src/platform/readiness-gateway.ts
- Evidence: https://github.com/corekraft/kore/issues/4954#issuecomment-7669081392
- Recorded: 2026-12-13

Attempt 6, head 437a1cb288c16dedb545e0485d84e152158c98e5 (both passes exit 0): The app host answers / with 200 and a verified certificate, and /api/me answers 302 to /oauth2/authorization/golden-path. Gap: the status condition of the Gateway was not read. Limit: a person login that lands in the app, the app database and the real Undercurrent images are not proven. Screenshots in the comment: sign-in page and template front page.
